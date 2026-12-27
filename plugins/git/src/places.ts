import type { BackgroundProgramFailed } from "@jade/plugin-sdk/server";

import { BackgroundPrograms } from "@jade/plugin-sdk/server";
import { Effect, Predicate } from "effect";

import { isRefusedFolder, runGit } from "./git.ts";
import { folderOf, nameOf } from "./paths.ts";

/** The files of a repository on the disk: its first folder, or a worktree beside it. */
export type Place = {
	readonly folder: string;

	/** The first folder of the repository, which is this one unless it is a worktree. */
	readonly first: string;
};

/** What a folder is in: a place, no repository, or nothing that the host lets a plugin see, as when it is gone. */
export type Location = Place | "outside" | "refused";

export const locate = Effect.fnUntraced(
	function* (folder: string): Effect.fn.Return<Location, BackgroundProgramFailed, BackgroundPrograms> {
		const { exitCode, standardOutput } = yield* runGit(folder, [
			"rev-parse",
			"--path-format=absolute",
			"--show-toplevel",
			"--git-dir",
			"--git-common-dir",
		]);

		const [top, own, common] = standardOutput.split("\n");

		if (exitCode !== 0 || top === undefined || common === undefined) return "outside";

		// A submodule keeps its data in the repository around it, and is no worktree of that.
		if (own === common) return { folder: top, first: top };

		return { folder: top, first: nameOf(common) === ".git" ? folderOf(common) : common };
	},
	Effect.catchIf(isRefusedFolder, () => Effect.succeed<Location>("refused")),
);

export function isPlace(location: Location): location is Place {
	return !Predicate.isString(location);
}

/**
 * The places where a session works before its agent edits anything: the one that its folder is in, or else those right
 * inside of it, for a folder that holds several repositories.
 */
export const findPlaces = Effect.fnUntraced(function* (folder: string) {
	const around = yield* locate(folder);

	if (isPlace(around)) return [around];

	const programs = yield* BackgroundPrograms;

	// The `.git` of a worktree and of a submodule is a file, and that one is written twice, which tells them apart.
	const { standardOutput } = yield* programs
		.run(
			"find",
			[
				".",
				"-mindepth",
				"2",
				"-maxdepth",
				"2",
				"-name",
				".git",
				"(",
				"-type",
				"d",
				"-o",
				"-type",
				"f",
				"-print",
				")",
				"-print",
			],
			{ folder },
		)
		.pipe(Effect.catchIf(isRefusedFolder, () => Effect.succeed({ standardOutput: "" })));

	const lines = standardOutput.split("\n").filter((line) => line.startsWith("./"));
	const inside = [...new Set(lines)].map((line) => `${folder}/${line.slice(2, -"/.git".length)}`);
	const isFile = (top: string) => lines.filter((line) => `${folder}/${line.slice(2)}` === `${top}/.git`).length > 1;

	const found = yield* Effect.forEach(
		inside,
		(top) => (isFile(top) ? locate(top) : Effect.succeed<Location>({ folder: top, first: top })),
		{ concurrency: "unbounded" },
	);

	return found.filter(isPlace);
});
