import { fileURLToPath } from "node:url";

import { checkOutHost } from "../host.ts";
import { hostInterfaces } from "./host-interfaces.ts";
import { sessionModel } from "./session-model.ts";

/** The generated files, by their path in `src/`. */
type Files = Map<string, string>;

const source = fileURLToPath(new URL("../../src/", import.meta.url));

async function generate(): Promise<Files> {
	const host = await checkOutHost();
	const schema = await Bun.file(`${host}/crates/jade-protocol/schema/host-protocol.schema.json`).json();
	const files: Files = new Map([["contract/generated/session-model.ts", sessionModel(schema)]]);

	for (const [name, content] of await hostInterfaces(host)) files.set(`server/generated/${name}`, content);

	return files;
}

/** The paths of the files that are missing, that differ, or that nothing generates any more. */
async function findStale(files: Files): Promise<string[]> {
	const stale = (await present()).filter((path) => !files.has(path));

	for (const [path, content] of files) {
		const file = Bun.file(`${source}${path}`);

		if (!(await file.exists()) || (await file.text()) !== content) stale.push(path);
	}

	return stale;
}

async function write(files: Files): Promise<void> {
	for (const path of await present()) await Bun.file(`${source}${path}`).delete();

	for (const [path, content] of files) await Bun.write(`${source}${path}`, content);
}

function present(): Promise<string[]> {
	return Array.fromAsync(new Bun.Glob("**/generated/*").scan(source));
}

const files = await generate();

if (!Bun.argv.includes("--check")) {
	await write(files);
	process.exit();
}

const stale = await findStale(files);

if (stale.length > 0) {
	console.error("These files of packages/plugin-sdk/src differ from Host at the revision of host.json:");
	console.error(stale.map((path) => `- ${path}`).join("\n"));
	console.error("Run `devenv tasks run plugins:generate`, and never edit them.");
	process.exit(1);
}
