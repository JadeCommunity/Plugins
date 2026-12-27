import type { Base } from "./base.ts";
import type { Status } from "./status.ts";
import type { ChangedFile, FileChange } from "@jade/plugin-sdk/contract";

import { Effect } from "effect";

import { literal, partsOf, readGit, runGit } from "./git.ts";

/** How many files git gets as arguments at once. */
const filesInArguments = 1000;

/** Of how many new files the lines are counted. The ones after them count as files without lines. */
const countedFiles = 10_000;

const changes: Partial<Record<string, FileChange>> = { A: "added", D: "deleted", R: "renamed" };

/** The files of a place that differ from `base`, also those that git does not follow yet, by their paths. */
export const readDifferences = Effect.fnUntraced(function* (folder: string, base: Base, status: Status) {
	const isSame = base.commit === status.commit && !status.isChanged;

	const [followed, added] = yield* Effect.all(
		[
			// A change inside of a submodule belongs to that one, and here it would be a file without lines.
			isSame
				? Effect.succeed("")
				: readGit(folder, ["diff", "--raw", "--numstat", "-z", "-M", "--ignore-submodules=dirty", base.commit, "--"]),
			readNewFiles(folder, status.untracked),
		],
		{ concurrency: "unbounded" },
	);

	return [...parseDifferences(followed), ...added].toSorted((one, other) => (one.path < other.path ? -1 : 1));
});

/** Reads the output of `diff --raw --numstat -z`: how each file changed, and then the lines of each. */
export function parseDifferences(output: string): ChangedFile[] {
	const parts = partsOf(output);
	const files = new Map<string, ChangedFile>();
	let index = 0;

	while (parts[index]?.startsWith(":")) {
		const letter = parts[index]?.split(" ")[4]?.[0] ?? "";
		const isRenamed = letter === "R";
		const [first = "", second = ""] = parts.slice(index + 1, index + 3);
		const path = isRenamed ? second : first;
		const change = changes[letter] ?? "modified";

		files.set(path, { path, ...(isRenamed && { oldPath: first }), change, linesAdded: 0, linesRemoved: 0 });
		index += isRenamed ? 3 : 2;
	}

	while (index < parts.length) {
		const [added = "", removed = "", ...names] = (parts[index] ?? "").split("\t");
		const name = names.join("\t");

		// The two paths of a renamed file are parts of their own.
		const path = name === "" ? (parts[index + 2] ?? "") : name;
		const file = files.get(path);

		index += name === "" ? 3 : 1;

		if (file === undefined) continue;

		const counts = added === "-" ? { binary: true } : { linesAdded: Number(added), linesRemoved: Number(removed) };

		files.set(path, { ...file, ...counts });
	}

	return [...files.values()];
}

/** The files that git does not follow. It counts their lines all the same, with its search for a line of any content. */
const readNewFiles = Effect.fnUntraced(function* (folder: string, paths: ReadonlyArray<string>) {
	const lines = new Map<string, number>();
	const binary = new Set<string>();

	for (let start = 0; start < Math.min(paths.length, countedFiles); start += filesInArguments) {
		const some = paths.slice(start, start + filesInArguments);
		const { standardOutput } = yield* search(folder, ["--count", "-I"], some);

		for (const line of standardOutput.split("\n").slice(0, -1)) {
			const [path = "", count = ""] = line.split("\0");

			lines.set(path, Number(count));
		}

		const silent = some.filter((path) => !lines.has(path));

		if (silent.length === 0) continue;

		// A file without a line in the first search is binary or empty, and an empty one has none here either.
		const withContent = yield* search(folder, ["--files-with-matches"], silent);

		for (const path of partsOf(withContent.standardOutput)) binary.add(path);
	}

	return paths.map((path): ChangedFile => {
		const file = { path, change: "added" as const, linesAdded: lines.get(path) ?? 0, linesRemoved: 0 };

		return binary.has(path) ? { ...file, binary: true } : file;
	});
});

function search(folder: string, options: ReadonlyArray<string>, paths: ReadonlyArray<string>) {
	return runGit(folder, ["grep", "--untracked", "-z", ...options, "-e", "", "--", ...paths.map(literal)]);
}
