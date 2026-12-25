import { $ } from "bun";
import { expect, test } from "bun:test";
import { readdir, rm } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));

// Inside the package, so that the example finds the SDK by its name.
const folder = `${root}dist/example`;

test("the plugin of the README compiles and builds", async () => {
	const readme = await Bun.file(`${root}README.md`).text();
	const [example, configuration, ...others] = readme.matchAll(/^```ts\n(.*?)^```$/gms);

	expect(others).toEqual([]);

	await rm(folder, { recursive: true, force: true });
	await Bun.write(`${folder}/src/server.ts`, example?.[1] ?? "");
	await Bun.write(`${folder}/tsdown.config.ts`, configuration?.[1] ?? "");
	await Bun.write(`${folder}/tsconfig.json`, '{ "extends": "../../tsconfig.plugin.json", "include": ["src"] }');

	const types = await $`bun x tsc --noEmit --project ${folder}`.cwd(root).nothrow().quiet();

	expect(types.stdout.toString()).toBe("");

	await $`bun x tsdown`.cwd(folder).quiet();

	expect((await readdir(`${folder}/dist`)).toSorted()).toEqual(["server.js", "server.js.map"]);
}, 30_000);
