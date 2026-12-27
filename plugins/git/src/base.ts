import type { References } from "./references.ts";
import type { Status } from "./status.ts";
import type { Comparison } from "@jade/plugin-sdk/contract";

import { Effect } from "effect";

import { runGit } from "./git.ts";
import { shortNameOf } from "./references.ts";

/** What the files of a place are compared with. */
export type Base = {
	readonly commit: string;

	/** The name for the person. */
	readonly name: string;
};

/** What a repository without a commit is compared with. Git knows this tree without having it. */
const emptyTree = "4b825dc642cb6eb9a060e54bf8d69288fbee4904";

/**
 * Finds what the files are compared with.
 *
 * Since the main branch, it is the commit where this branch left it. A local `main` is often older than `origin/main` and
 * can also be newer, so git gets both and finds the last commit that the branch shares with either. On the main branch
 * itself only the remote one is left, and what is not pushed shows. Without any, it is what is not committed.
 */
export const findBase = Effect.fnUntraced(function* (
	folder: string,
	comparison: Comparison,
	{ commit, branch, hasConflict, pushedTo }: Status,
	{ main }: References,
) {
	if (commit === undefined) return { commit: emptyTree, name: "HEAD" };

	const uncommitted: Base = { commit, name: "HEAD" };
	const others = main.filter((reference) => reference !== `refs/heads/${branch}`);
	const [first] = others;
	const last = others.at(-1);

	if (comparison === "uncommitted" || first === undefined || last === undefined) return uncommitted;

	// The usual case on the main branch, which git answered with the state of the files.
	if (others.length === 1 && pushedTo === shortNameOf(first)) return { commit, name: pushedTo };

	// While a merge stands still, what it brings from the main branch is no change of this one.
	const merging = hasConflict ? yield* runGit(folder, ["merge-base", first, "HEAD", "MERGE_HEAD"]) : undefined;
	const { exitCode, standardOutput } =
		merging?.exitCode === 0 ? merging : yield* runGit(folder, ["merge-base", "HEAD", ...others]);

	// Two branches that share no commit have no place where one left the other.
	if (exitCode !== 0) return uncommitted;

	return { commit: standardOutput.trim(), name: shortNameOf(last) };
});
