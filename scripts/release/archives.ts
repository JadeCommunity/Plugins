import type { DefaultPlugin } from "./plugins.ts";

import { $ } from "bun";
import { copyFile, mkdir, rm } from "node:fs/promises";

import { buildServer } from "@jade/plugin-sdk/build";
import { Effect } from "effect";

import { readPlugins } from "./plugins.ts";

/** The file with the SHA-256 of every other file of a release, in the format of `shasum`. */
const hashes = "SHA256SUMS";

/**
 * Makes the files of a release in the folder `output`, and gives their version and their hashes: `<plugin>.tar` for each
 * default plugin, `<plugin>.server.js.map` for each one with code, and `SHA256SUMS`.
 *
 * The same sources give the same bytes on every machine. An archive has its files in order and without the time, the owner
 * and the permissions of the machine, and it is not compressed, because compressors differ between processors.
 */
export const makeArchives = Effect.fn("makeArchives")(function* (output: string) {
	const { version, plugins } = yield* readPlugins;

	yield* Effect.promise(() => rm(output, { recursive: true, force: true }));
	yield* Effect.promise(() => mkdir(output, { recursive: true }));

	const files = yield* Effect.forEach(plugins, (plugin) => archive(plugin, output));

	const lines = yield* Effect.forEach(files.flat(), (file) => {
		return Effect.map(hashOf(`${output}/${file}`), (hash) => `${hash}  ${file}\n`);
	});

	yield* Effect.promise(() => Bun.write(`${output}/${hashes}`, lines.join("")));

	return { version, hashes: lines.join("") };
});

/** Builds a plugin, and gives the names of the files that it has in a release. */
const archive = Effect.fnUntraced(function* (plugin: DefaultPlugin, output: string) {
	const { folder, identifier, files } = plugin;
	const name = `${identifier}.tar`;
	const sourceMap = `${identifier}.server.js.map`;

	if (plugin.hasServer) {
		const bundle = yield* buildServer(folder);

		yield* Effect.promise(() => copyFile(bundle.sourceMap, `${output}/${sourceMap}`));
	}

	const sameEverywhere = [
		"--format=ustar",
		"--mtime=@0",
		"--owner=0",
		"--group=0",
		"--numeric-owner",
		"--mode=u=rw,go=r",
	];

	yield* Effect.promise(
		() => $`tar --create --file ${output}/${name} --directory ${folder} ${sameEverywhere} ${files}`,
	);

	return plugin.hasServer ? [name, sourceMap] : [name];
});

function hashOf(path: string): Effect.Effect<string> {
	return Effect.promise(async () => new Bun.CryptoHasher("sha256").update(await Bun.file(path).bytes()).digest("hex"));
}
