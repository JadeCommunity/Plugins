import { afterEach, beforeEach, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { build } from "tsdown";

import { readableStack, serverConfiguration } from "../../src/build/index.ts";

const emptyPlugin = "export const plugin = { agents: new Map() };";

let folder = "";

beforeEach(async () => {
	// Rolldown gives the files by their real path, and the temporary folder of macOS is behind a link.
	folder = await realpath(await mkdtemp(join(tmpdir(), "jade-build-")));
});

afterEach(async () => {
	await rm(folder, { recursive: true });
});

/** Builds a plugin with the files `sources`, and gives what the build wrote. */
async function buildWith(sources: Record<string, string>, plugin = folder) {
	await Promise.all(Object.entries(sources).map(([path, text]) => Bun.write(join(plugin, "src", path), text)));
	await build({ ...serverConfiguration(), config: false, cwd: plugin, logLevel: "silent" });

	const read = (file: string) => Bun.file(join(plugin, "dist", file)).text();

	return { server: await read("server.js"), sourceMap: await read("server.js.map") };
}

test("a build gives one module that exports what the runner calls and imports only the host", async () => {
	const { server } = await buildWith({
		"server.ts": 'export { plugin } from "./plugin.ts"; globalThis.later = () => import("./later.ts");',
		"plugin.ts": emptyPlugin,
		"later.ts": "export const later = 1;",
	});

	const { exports, imports } = new Bun.Transpiler({ loader: "js" }).scan(server);

	expect(exports.toSorted()).toEqual(["agents", "driver"]);
	expect(imports).toEqual([{ kind: "import-statement", path: "jade:host/programs" }]);
});

const parts = [
	{ parts: { changes: true }, events: ["changeEvents"], modules: ["jade:host/changes"] },
	{ parts: { worktrees: true }, events: ["worktreeEvents"], modules: ["jade:host/worktrees"] },
	{
		parts: { changes: true, worktrees: true },
		events: ["changeEvents", "worktreeEvents"],
		modules: ["jade:host/changes", "jade:host/worktrees"],
	},
];

test.each(parts)("a plugin with $parts exports and imports what that needs", async ({ parts, events, modules }) => {
	await Bun.write(join(folder, "src/server.ts"), emptyPlugin);
	await build({ ...serverConfiguration(parts), config: false, cwd: folder, logLevel: "silent" });

	const server = await Bun.file(join(folder, "dist/server.js")).text();
	const { exports, imports } = new Bun.Transpiler({ loader: "js" }).scan(server);

	expect(exports.toSorted()).toEqual(["agents", "driver", "programEvents", ...events].toSorted());

	expect(imports.map(({ path }) => path).toSorted()).toEqual(
		["jade:host/background-programs", "jade:host/programs", ...modules].toSorted(),
	);
});

test("two builds in different folders have the same bytes, and the texts in the source map hold no path", async () => {
	const first = await buildWith({ "server.ts": emptyPlugin }, join(folder, "first"));
	const second = await buildWith({ "server.ts": emptyPlugin }, join(folder, "other"));

	expect(second).toEqual(first);
	expect(JSON.parse(first.sourceMap).sourcesContent.join("\n")).not.toContain(folder);
});

test("a stack of the bundle becomes one of the sources, and a place that the map does not know stays", async () => {
	const { server, sourceMap } = await buildWith({
		"server.ts": `${emptyPlugin}\n\nexport const other = 1;\nconsole.error("here");`,
	});

	const line = server.split("\n").findIndex((text) => text.includes('console.error("here")')) + 1;
	const stack = readableStack(`at start (server.js:${line}:1)\nat next (native)`, sourceMap);

	expect(stack).toMatch(/^at start \(.*src\/server\.ts:4:1\)\nat next \(native\)$/);
});

test("a plugin that imports a module of Node does not build, and the error names the module and the file", async () => {
	const building = buildWith({
		"server.ts": `import { files } from "./files.ts"; ${emptyPlugin} globalThis.files = files;`,
		"files.ts":
			'import { readFileSync } from "node:fs"; import path from "path"; export const files = [readFileSync, path];',
	});

	await expect(building).rejects.toThrow("- src/files.ts imports node:fs\n- src/files.ts imports path");
	expect(existsSync(join(folder, "dist"))).toBe(false);
});

test.each(['() => import("bun:sqlite")', 'require("bun:sqlite")'])("the import in %s is found too", async (code) => {
	const building = buildWith({ "server.ts": `${emptyPlugin} globalThis.later = ${code};` });

	await expect(building).rejects.toThrow("- src/server.ts imports bun:sqlite");
});

test("a module without the export plugin does not build, and the error says what is missing", async () => {
	await expect(buildWith({ "server.ts": "export const other = 1;" })).rejects.toThrow('"plugin" is not exported by');
});
