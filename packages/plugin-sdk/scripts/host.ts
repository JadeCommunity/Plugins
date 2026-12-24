import { $ } from "bun";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rename, rm } from "node:fs/promises";
import { fileURLToPath } from "node:url";

import host from "../host.json";

/** Where the checkouts of Host go, one for each revision. */
const checkouts = fileURLToPath(new URL("../../../target/host/", import.meta.url));

/**
 * The folder of a checkout of Host at the revision of `host.json`. The first call at a revision fetches it, and the
 * others find it.
 */
export async function checkOutHost(): Promise<string> {
	const folder = `${checkouts}${host.revision}`;

	if (existsSync(folder)) return folder;

	await mkdir(checkouts, { recursive: true });

	// The type check and the build of the runner can both be the first. Each fetches into a folder of its own, and the
	// one that ends first gives it the name.
	const incoming = await mkdtemp(`${checkouts}incoming-`);

	try {
		await $`git init --quiet`.cwd(incoming);
		await $`git fetch --quiet --depth 1 ${host.repository} ${host.revision}`.cwd(incoming);
		await $`git checkout --quiet --detach FETCH_HEAD`.cwd(incoming);
		await rename(incoming, folder);
	} catch (error) {
		await rm(incoming, { recursive: true, force: true });

		if (!existsSync(folder)) throw error;
	}

	return folder;
}
