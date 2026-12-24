import { $ } from "bun";
import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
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

	// Git writes the working tree last, so a checkout that was interrupted has no such file.
	if (existsSync(`${folder}/wit/host.wit`)) return folder;

	await mkdir(folder, { recursive: true });

	await $`git init --quiet`.cwd(folder);
	await $`git fetch --quiet --depth 1 ${host.repository} ${host.revision}`.cwd(folder);
	await $`git checkout --quiet --detach FETCH_HEAD`.cwd(folder);

	return folder;
}
