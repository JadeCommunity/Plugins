import { Effect } from "effect";

import { partsOf, readGit } from "./git.ts";

/** What the branches of a repository say. */
export type References = {
	/** The folders in which a branch is checked out. A worktree without a branch is not here. */
	readonly worktrees: ReadonlyArray<string>;

	/** The default branch, here and in the remote repository, whichever of the two there is. */
	readonly main: ReadonlyArray<string>;
};

const branches = "refs/heads/";
const remotes = "refs/remotes/";

/** Names of a default branch, for a repository whose remote one does not say which it is. */
const usualNames = ["main", "master"];

const format = "--format=%(refname)%00%(symref)%00%(worktreepath)%00";

/** Reads where the branches of a repository are, and which one is its default. */
export const readReferences = Effect.fnUntraced(function* (folder: string) {
	const ofRemotes = ["HEAD", ...usualNames].map((name) => `${remotes}*/${name}`);
	const output = yield* readGit(folder, ["for-each-ref", format, branches, ...ofRemotes]);

	return parseReferences(output);
});

/** Reads the output of `for-each-ref`, with the name, the target and the folder of each reference. */
export function parseReferences(output: string): References {
	const parts = partsOf(output.replaceAll("\0\n", "\0"));
	const targets = new Map<string, string>();
	const worktrees: string[] = [];

	for (let index = 0; index + 2 < parts.length; index += 3) {
		const [name = "", target = "", worktree = ""] = parts.slice(index, index + 3);

		targets.set(name, target);

		if (worktree !== "") worktrees.push(worktree);
	}

	return { worktrees, main: mainOf(targets) };
}

function mainOf(targets: ReadonlyMap<string, string>): string[] {
	const found = [...targets.keys()].filter((name) => name.startsWith(remotes)).map((name) => name.split("/")[2] ?? "");
	const remote = `${remotes}${found.includes("origin") ? "origin" : found[0]}/`;
	const target = targets.get(`${remote}HEAD`);
	const isThere = (name: string) => targets.has(`${remote}${name}`) || targets.has(`${branches}${name}`);
	const name = target?.startsWith(remote) ? target.slice(remote.length) : usualNames.find(isThere);

	if (name === undefined) return [];

	return [`${remote}${name}`, `${branches}${name}`].filter((reference) => {
		// The remote HEAD names a branch that the output has no line for, unless it is one of the usual ones.
		return targets.has(reference) || reference === target;
	});
}

/** The name of a reference for the person, such as `main` or `origin/main`. */
export function shortNameOf(reference: string): string {
	return reference.replace(/^refs\/(?:heads|remotes)\//, "");
}
