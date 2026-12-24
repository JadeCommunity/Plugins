import { afterEach, beforeEach, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { Effect } from "effect";

import { buildServer, BundleFailed, ImportsForbidden, readableStack } from "../../src/build/index.ts";

let folder = "";

beforeEach(async () => {
	folder = await mkdtemp(join(tmpdir(), "jade-build-"));
});

afterEach(async () => {
	await rm(folder, { recursive: true });
});

function write(files: Record<string, string>) {
	return Promise.all(Object.entries(files).map(([path, text]) => Bun.write(join(folder, path), text)));
}

const failure = () => Effect.runPromise(Effect.flip(buildServer(folder)));

test("a build gives one module that exports what the runner calls and imports only the host", async () => {
	await write({ "src/server.ts": 'export { plugin } from "./plugin.ts";', "src/plugin.ts": emptyPlugin });

	const { server, sourceMap } = await Effect.runPromise(buildServer(folder));
	const { exports, imports } = new Bun.Transpiler({ loader: "js" }).scan(await Bun.file(server).text());

	expect(exports.toSorted()).toEqual(["agents", "driver"]);
	expect(imports).toEqual([{ kind: "import-statement", path: "jade:host/programs" }]);
	expect(await Bun.file(sourceMap).json()).toMatchObject({ version: 3 });
});

test("the texts in the source map hold no path of the machine", async () => {
	await write({ "src/server.ts": emptyPlugin });

	const { sourceMap } = await Effect.runPromise(buildServer(folder));
	const { sourcesContent } = await Bun.file(sourceMap).json();

	expect(sourcesContent.join("\n")).toContain('from "jade-plugin-entry/plugin"');
	expect(sourcesContent.join("\n")).not.toContain(folder);
});

test("a stack of the bundle becomes one of the sources, and a place that the map does not know stays", async () => {
	await write({ "src/server.ts": `${emptyPlugin}\n\nexport const other = 1;\nconsole.error("here");` });

	const { server, sourceMap } = await Effect.runPromise(buildServer(folder));
	const lines = (await Bun.file(server).text()).split("\n");
	const line = lines.findIndex((text) => text.includes('console.error("here")')) + 1;
	const stack = readableStack(`at start (server.js:${line}:1)\nat next (native)`, await Bun.file(sourceMap).text());

	expect(stack).toMatch(/^at start \(.*src\/server\.ts:4:1\)\nat next \(native\)$/);
});

test("a plugin that imports a module of Node does not build, and the error names the module and the file", async () => {
	await write({
		"src/server.ts": `import { files } from "./files.ts"; ${emptyPlugin} globalThis.files = files;`,
		"src/files.ts":
			'import { readFileSync } from "node:fs"; import path from "path"; export const files = [readFileSync, path];',
	});

	const error = await failure();

	expect(error).toBeInstanceOf(ImportsForbidden);
	expect(error.message).toContain("- src/files.ts imports node:fs\n- src/files.ts imports path");
	expect(existsSync(join(folder, "dist"))).toBe(false);
});

test("an import that only runs later is found too", async () => {
	await write({ "src/server.ts": `${emptyPlugin} globalThis.later = () => import("bun:sqlite");` });

	expect(await failure()).toMatchObject({ imports: [{ module: "bun:sqlite", importer: "src/server.ts" }] });
});

test("a module without the export plugin does not build, and the error says what is missing", async () => {
	await write({ "src/server.ts": "export const other = 1;" });

	const error = await failure();

	expect(error).toBeInstanceOf(BundleFailed);
	expect(error.message).toContain('"plugin"');
});

const emptyPlugin = "export const plugin = { agents: new Map() };";
