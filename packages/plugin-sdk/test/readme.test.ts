import { $ } from "bun";
import { expect, test } from "bun:test";
import { readdir, rm } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));

// Inside the package, so that the example finds the SDK by its name.
const folder = `${root}dist/example`;

test("the plugins of the README compile and build", async () => {
	const readme = await Bun.file(`${root}README.md`).text();
	const [agent, changes, worktrees, configuration, ...others] = readme.matchAll(/^```ts\n(.*?)^```$/gms);

	expect(others).toEqual([]);

	await build("agent", agent?.[1], configuration?.[1]);
	await build("changes", changes?.[1], configuration?.[1]?.replace("()", "({ changes: true })"));
	await build("worktrees", worktrees?.[1], configuration?.[1]?.replace("()", "({ worktrees: true })"));
}, 30_000);

async function build(name: string, source = "", configuration = ""): Promise<void> {
	const example = `${folder}/${name}`;

	await rm(example, { recursive: true, force: true });
	await Bun.write(`${example}/src/server.ts`, source);
	await Bun.write(`${example}/tsdown.config.ts`, configuration);
	await Bun.write(`${example}/tsconfig.json`, '{ "extends": "../../../tsconfig.plugin.json", "include": ["src"] }');

	const types = await $`bun x tsc --noEmit --project ${example}`.cwd(root).nothrow().quiet();

	expect(types.stdout.toString()).toBe("");

	await $`bun x tsdown`.cwd(example).quiet();

	expect((await readdir(`${example}/dist`)).toSorted()).toEqual(["server.js", "server.js.map"]);
}
