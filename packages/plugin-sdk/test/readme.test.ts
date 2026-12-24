import { $ } from "bun";
import { expect, test } from "bun:test";
import { rm } from "node:fs/promises";
import { fileURLToPath } from "node:url";

import { Effect } from "effect";

import { buildServer } from "../src/build/index.ts";

const root = fileURLToPath(new URL("../", import.meta.url));

// Inside the package, so that the example finds the SDK by its name.
const folder = `${root}dist/example`;

test("the plugin of the README compiles and builds", async () => {
	const readme = await Bun.file(`${root}README.md`).text();
	const [example, ...others] = readme.matchAll(/^```ts\n(.*?)^```$/gms);

	expect(others).toEqual([]);

	await rm(folder, { recursive: true, force: true });
	await Bun.write(`${folder}/src/server.ts`, example?.[1] ?? "");
	await Bun.write(`${folder}/tsconfig.json`, '{ "extends": "../../tsconfig.plugin.json", "include": ["src"] }');

	const types = await $`bun x tsc --noEmit --project ${folder}`.cwd(root).nothrow().quiet();

	expect(types.stdout.toString()).toBe("");
	expect(await Effect.runPromise(buildServer(folder))).toEqual({
		server: `${folder}/dist/server.js`,
		sourceMap: `${folder}/dist/server.js.map`,
	});
}, 30_000);
