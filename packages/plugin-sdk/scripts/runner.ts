import { $ } from "bun";
import { rm } from "node:fs/promises";
import { fileURLToPath } from "node:url";

import host from "../host.json";
import { checkOutHost } from "./host.ts";

/** Where the tests find the runner. The file `revision` says of which Host it is. */
const output = fileURLToPath(new URL("../dist/runner", import.meta.url));

const revision = Bun.file(`${output}/revision`);

/**
 * Builds the component `jade-runner` of Host, and turns it into JavaScript and core WebAssembly, which Bun runs. The code
 * that executes a plugin is then the one of the host, QuickJS included.
 */
async function buildRunner(): Promise<void> {
	const folder = await checkOutHost();

	await $`cargo build --locked --package jade-runner --target wasm32-wasip2`.cwd(folder);
	await rm(output, { recursive: true, force: true });

	const component = `${folder}/target/wasm32-wasip2/debug/jade_runner.wasm`;

	// Without --no-install and before `bun install`, bunx runs another package of npm that has this name.
	await $`bunx --no-install jco transpile ${component} --name runner --instantiation sync --no-typescript --out-dir ${output}`.quiet();
	await Bun.write(revision, host.revision);
}

if (!(await revision.exists()) || (await revision.text()) !== host.revision) await buildRunner();
