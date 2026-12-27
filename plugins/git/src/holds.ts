import type { References } from "./references.ts";
import type { WorktreeHold } from "@jade/plugin-sdk/contract";

import { BackgroundPrograms } from "@jade/plugin-sdk/server";
import { Effect } from "effect";

import { firstLineOf, partsOf, readGit, runGit } from "./git.ts";
import { cacheFolders, isRebuildable } from "./rebuildable.ts";
import { readReferences } from "./references.ts";

/** How many paths of a reason the person sees. */
const shownPaths = 20;

/** The files that a worktree has beside its commit. */
type Files = {
	/** Those that are not committed, also the ones that git does not follow. */
	readonly uncommitted: ReadonlyArray<string>;

	/** Those that git ignores. A folder that is ignored whole is one of them. */
	readonly ignored: ReadonlyArray<string>;
};

/**
 * Finds what would be lost with a worktree. The rules are those of `worktree_remove` of the Jade workspace (D-0073):
 * nothing that is not committed, no ignored file but the ones that come back by themselves, and every commit on the main
 * branch or in a merged pull request.
 */
export const findHolds = Effect.fnUntraced(function* (folder: string) {
	const [files, commits, nested] = yield* Effect.all([readFiles(folder), findUnmerged(folder), findNested(folder)], {
		concurrency: "unbounded",
	});

	const isOther = (path: string) => nested.paths.includes(path.replace(/\/$/, ""));
	const uncommitted = files.uncommitted.filter((path) => !isOther(path));
	const ignored = files.ignored.filter((path) => !isRebuildable(path) && !isOther(path));

	return [
		...pathsHold("files", uncommitted),
		...pathsHold("ignoredFiles", ignored),
		...commits,
		...pathsHold("nested", nested.paths),
		...(nested.problem === undefined ? [] : [{ kind: "nested", problem: nested.problem } as const]),
	];
});

function pathsHold(kind: "files" | "ignoredFiles" | "nested", paths: ReadonlyArray<string>): WorktreeHold[] {
	return paths.length === 0 ? [] : [{ kind, count: paths.length, paths: paths.slice(0, shownPaths) }];
}

const readFiles = Effect.fnUntraced(function* (folder: string) {
	return parseFiles(
		yield* readGit(folder, [
			"status",
			"--porcelain",
			"-z",
			"--ignored=matching",
			// The person can have told git to say nothing about these.
			"--untracked-files=normal",
			"--ignore-submodules=none",
		]),
	);
});

/** Reads the output of `status --porcelain -z`. */
export function parseFiles(output: string): Files {
	const parts = partsOf(output);
	const uncommitted: string[] = [];
	const ignored: string[] = [];

	for (let index = 0; index < parts.length; index += 1) {
		const part = parts[index] ?? "";
		const state = part.slice(0, 2);

		(state === "!!" ? ignored : uncommitted).push(part.slice(3));

		// The path that a renamed or copied file had is a part of its own.
		if (/[RC]/.test(state)) index += 1;
	}

	return { uncommitted, ignored };
}

/**
 * The commits that are neither on the main branch nor in a merged pull request.
 *
 * A merge with rebase puts other commits with the same changes on the main branch, so git compares the changes. Of a merge
 * that made one commit of several, only the forge knows. When that cannot be asked, the commits count and say why.
 */
const findUnmerged = Effect.fnUntraced(function* (folder: string) {
	const [references, head, branch, remotes] = yield* Effect.all(
		[
			readReferences(folder),
			readGit(folder, ["rev-parse", "HEAD"]),
			readGit(folder, ["branch", "--show-current"]),
			readGit(folder, ["remote"]),
		],
		{ concurrency: "unbounded" },
	);

	const missing = yield* countMissing(folder, references, branch.trim());

	if (missing === 0) return [];

	const hold: WorktreeHold = { kind: "commits", ...(missing !== undefined && { count: missing }) };

	// Without a branch there is no pull request, and without a remote repository no forge.
	if (branch.trim() === "" || remotes.trim() === "")
		return [missing === undefined ? { ...hold, problem: "the repository has no main branch to compare with" } : hold];

	const merged = yield* readMerged(folder, branch.trim());

	if (typeof merged === "string") return [{ ...hold, problem: merged }];

	for (const commit of merged) {
		if (commit === head.trim()) return [];

		// A commit that is not here gives an error, and then nothing is known about it.
		const { exitCode } = yield* runGit(folder, ["merge-base", "--is-ancestor", "HEAD", commit]);

		if (exitCode === 0) return [];
	}

	return [hold];
});

/** How many commits the main branch lacks, here or in the remote repository. Nothing when there is no main branch. */
const countMissing = Effect.fnUntraced(function* (folder: string, { main }: References, branch: string) {
	// The main branch itself says nothing about what is not pushed, unless it is all there is.
	const others = main.filter((reference) => reference !== `refs/heads/${branch}`);

	const counts = yield* Effect.forEach(others.length > 0 ? others : main, (reference) => {
		return readGit(folder, ["rev-list", "--count", "--right-only", "--cherry-pick", `${reference}...HEAD`]);
	});

	return counts.length === 0 ? undefined : Math.min(...counts.map(Number));
});

/** The last commit of each merged pull request of a branch, or why nobody knows. */
const readMerged = Effect.fnUntraced(
	function* (folder: string, branch: string) {
		const programs = yield* BackgroundPrograms;
		const parameters = ["pr", "list", "--head", branch, "--state", "merged", "--json", "headRefOid"];

		const { exitCode, standardOutput, standardError } = yield* programs.run(
			"gh",
			[...parameters, "--jq", ".[].headRefOid"],
			{ folder },
		);

		if (exitCode !== 0) return `gh does not know the merged pull requests: ${firstLineOf(standardError)}`;

		return standardOutput.split("\n").filter((commit) => commit !== "");
	},
	Effect.catch(({ message }) => Effect.succeed(`the merged pull requests are not known: ${message}`)),
);

/** The folders in a worktree that have a repository or a worktree of their own. A submodule is one too. */
const findNested = Effect.fnUntraced(function* (folder: string) {
	const programs = yield* BackgroundPrograms;
	const skipped = cacheFolders.flatMap((name, index) => [...(index > 0 ? ["-o"] : []), "-name", name]);

	const { exitCode, standardOutput, standardError } = yield* programs.run(
		"find",
		[".", "(", ...skipped, ")", "-prune", "-o", "-name", ".git", "-print0"],
		{ folder },
	);

	const paths = partsOf(standardOutput)
		.filter((path) => path !== "./.git")
		.map((path) => path.slice(2, -"/.git".length));

	// A folder that cannot be read can hide one.
	return { paths, problem: exitCode === 0 ? undefined : firstLineOf(standardError) };
});
