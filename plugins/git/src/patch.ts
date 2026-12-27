import type { FileRequest } from "@jade/plugin-sdk/server";

import { BackgroundPrograms, FileChangeContent } from "@jade/plugin-sdk/server";
import { Effect, Option } from "effect";

import { findBase } from "./base.ts";
import { literal, readGit } from "./git.ts";
import { isPlace, locate } from "./places.ts";
import { readReferences } from "./references.ts";
import { readStatus } from "./status.ts";

/** The longest patch that a client shows. */
const outputBytes = 4 * 1024 * 1024;

/** The form of a patch, whatever the person set for their own. */
const form = ["--no-color", "--src-prefix=a/", "--dst-prefix=b/"];

/** Gives the change of one file since `commit`, or since what git finds when no list told it. */
export const readPatch = Effect.fnUntraced(function* (request: FileRequest, commit: string | undefined) {
	const { repository, path, oldPath } = request;
	const base = commit ?? (yield* findCommit(request));

	if (base === undefined) return FileChangeContent.Gone();

	const paths = oldPath === undefined ? [path] : [oldPath, path];
	const change = yield* keepPatch(repository, ["diff", ...form, "-M", base, "--", ...paths.map(literal)]);

	if (Option.isSome(change)) return change.value;

	// Git compares only files that it follows. A new one has no other side, and any file is new beside an empty one.
	const untracked = yield* readGit(repository, [
		"ls-files",
		"--others",
		"--exclude-standard",
		"-z",
		"--",
		literal(path),
	]);

	if (untracked === "") return FileChangeContent.Gone();

	const added = yield* keepPatch(repository, ["diff", ...form, "--no-index", "--", "/dev/null", path]);

	return Option.getOrElse(added, FileChangeContent.Gone);
});

/** Runs git for a patch, which stays in the host. There is none when git writes nothing. */
const keepPatch = Effect.fnUntraced(
	function* (folder: string, parameters: ReadonlyArray<string>) {
		const programs = yield* BackgroundPrograms;
		const { beginning, output, outputBytes: length } = yield* programs.keep("git", parameters, { folder, outputBytes });

		if (length === 0) return Option.none<FileChangeContent>();

		// The headers of a patch come before its first change, and a binary file has none.
		const headers = beginning.split("\n@@ ")[0] ?? "";

		if (/^Binary files .* differ$/m.test(headers)) {
			yield* programs.release(output);

			return Option.some(FileChangeContent.Binary());
		}

		return Option.some(FileChangeContent.Patch(output));
	},
	Effect.catchIf(
		({ reason }) => reason === "output-too-large",
		() => Effect.succeedSome(FileChangeContent.TooLarge()),
	),
	Effect.catchIf(
		({ reason }) => reason === "folder-refused",
		() => Effect.succeedNone,
	),
);

/** What the files of a repository are compared with, in an instance that never made its list. */
const findCommit = Effect.fnUntraced(function* ({ repository, comparison }: FileRequest) {
	const place = yield* locate(repository);

	if (!isPlace(place)) return undefined;

	const { folder } = place;
	const [references, status] = yield* Effect.all([readReferences(folder), readStatus(folder)], {
		concurrency: "unbounded",
	});
	const { commit } = yield* findBase(folder, comparison, status, references);

	return commit;
});
