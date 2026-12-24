import { $ } from "bun";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** The types of the interfaces of `wit/host.wit`, by the name of their file, as jco writes them. */
export async function hostInterfaces(host: string): Promise<Map<string, string>> {
	const folder = await mkdtemp(join(tmpdir(), "jade-host-interfaces-"));

	try {
		await $`bunx jco types ${host}/wit --world-name driver-entry --out-dir ${folder}`.quiet();

		const names = await readdir(`${folder}/interfaces`);
		const files = names
			.toSorted()
			.map(async (name) => [name, await Bun.file(`${folder}/interfaces/${name}`).text()] as const);

		return new Map(await Promise.all(files));
	} finally {
		await rm(folder, { recursive: true });
	}
}
