import { Effect } from "effect";

import { partsOf, readGit } from "./git.ts";

/** What git says about the files of a place, before anything is compared. */
export type Status = {
	/** The commit that is checked out. A new repository has none. */
	readonly commit: string | undefined;

	/** The branch, or nothing when a commit is checked out without one. */
	readonly branch: string | undefined;

	/** The remote branch that has everything of this one, such as `origin/main`, when there is one. */
	readonly pushedTo: string | undefined;

	/** Whether a file that git follows differs from the commit. */
	readonly isChanged: boolean;

	/** Whether a merge stopped at a conflict. */
	readonly hasConflict: boolean;

	/** The files that git does not follow, without those that it ignores. */
	readonly untracked: ReadonlyArray<string>;

	/** The submodules in which something changed. */
	readonly submodules: ReadonlyArray<string>;

	/** The folders of other repositories, such as a worktree inside of this one. */
	readonly nested: ReadonlyArray<string>;
};

/** How many fields come before the path in each kind of line. */
const fieldsBeforePath: Partial<Record<string, number>> = { "1": 8, "2": 9, u: 10 };

export const readStatus = Effect.fnUntraced(function* (folder: string) {
	const output = yield* readGit(folder, ["status", "--porcelain=v2", "--branch", "-z", "--untracked-files=all"]);

	return parseStatus(output);
});

/** Reads the output of `status --porcelain=v2 --branch -z`. */
export function parseStatus(output: string): Status {
	const parts = partsOf(output);
	const headers = new Map<string, string>();
	const untracked: string[] = [];
	const submodules: string[] = [];
	const nested: string[] = [];
	let isChanged = false;
	let hasConflict = false;

	for (let index = 0; index < parts.length; index += 1) {
		const part = parts[index] ?? "";
		const kind = part.slice(0, part.indexOf(" "));

		if (kind === "#") {
			const [, name = "", ...values] = part.split(" ");

			headers.set(name, values.join(" "));
			continue;
		}

		if (kind === "?") {
			const path = part.slice(2);

			// Only a folder with a repository of its own is not listed by its files.
			if (path.endsWith("/")) nested.push(path.slice(0, -1));
			else untracked.push(path);

			continue;
		}

		isChanged = true;
		hasConflict ||= kind === "u";

		// The path that a renamed file had is a part of its own.
		if (kind === "2") index += 1;

		const fields = part.split(" ");

		if (fields[2]?.startsWith("S")) submodules.push(fields.slice(fieldsBeforePath[kind]).join(" "));
	}

	const commit = headers.get("branch.oid");
	const branch = headers.get("branch.head");

	return {
		commit: commit === "(initial)" ? undefined : commit,
		branch: branch === "(detached)" ? undefined : branch,
		pushedTo: headers.get("branch.ab")?.startsWith("+0 ") ? headers.get("branch.upstream") : undefined,
		isChanged,
		hasConflict,
		untracked,
		submodules,
		nested,
	};
}
