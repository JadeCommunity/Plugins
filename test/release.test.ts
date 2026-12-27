import { $ } from "bun";
import { afterEach, beforeAll, beforeEach, expect, test } from "bun:test";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { Effect } from "effect";

import { makeArchives } from "../scripts/release/archives.ts";

const root = fileURLToPath(new URL("../", import.meta.url));

// A command of Bun starts when something awaits it, which `beforeAll` does not do.
const build = async () => {
	await $`bun run build`.cwd(root).quiet();
};

let folder = "";

beforeAll(build, 30_000);

beforeEach(async () => {
	folder = await mkdtemp(join(tmpdir(), "jade-release-"));
});

afterEach(async () => {
	await rm(folder, { recursive: true });
});

test("a release has an archive of each default plugin, the source maps, and the hash of each file", async () => {
	const { version, hashes } = await Effect.runPromise(makeArchives(folder));
	const files = (await readdir(folder)).toSorted();

	expect(version).toMatch(/^\d+\.\d+\.\d+$/);

	expect(files).toEqual([
		"SHA256SUMS",
		"claude-code.server.js.map",
		"claude-code.tar",
		"git.server.js.map",
		"git.tar",
		"jade-themes.tar",
		"pi.server.js.map",
		"pi.tar",
	]);

	expect(await Bun.file(join(folder, "SHA256SUMS")).text()).toBe(hashes);
	expect(await $`shasum --algorithm 256 --check --quiet SHA256SUMS`.cwd(folder).text()).toBe("");
});

test("an archive holds what the host reads, and nothing of the machine that made it", async () => {
	await Effect.runPromise(makeArchives(folder));

	const list = (name: string) => $`tar --list --verbose --numeric-owner --utc --file ${name}`.cwd(folder).text();
	const entries = (await list("pi.tar")).trimEnd().split("\n");

	expect(entries.map((entry) => entry.replace(/^(\S+ \S+) +\d+ /, "$1 "))).toEqual([
		"-rw-r--r-- 0/0 1970-01-01 00:00 dist/server.js",
		"-rw-r--r-- 0/0 1970-01-01 00:00 extension/jade.ts",
		"-rw-r--r-- 0/0 1970-01-01 00:00 icon.svg",
		"-rw-r--r-- 0/0 1970-01-01 00:00 plugin.toml",
	]);

	expect(await list("jade-themes.tar")).toContain(" themes/jade-dark.json\n");
	expect(await list("git.tar")).toContain(" icon.svg\n");
});

test("two builds of the same sources have the same bytes", async () => {
	const first = await Effect.runPromise(makeArchives(folder));

	await Bun.sleep(1100);
	await build();

	expect(await Effect.runPromise(makeArchives(folder))).toEqual(first);
}, 30_000);
