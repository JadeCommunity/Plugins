import type { Place } from "./places.ts";
import type { ProjectRepository, RepositoryWorktree } from "@jade/plugin-sdk/contract";
import type { Worktrees } from "@jade/plugin-sdk/server";

import { Effect, Option } from "effect";

import { readGit } from "./git.ts";
import { findHolds } from "./holds.ts";
import { isWithin, nameOf } from "./paths.ts";
import { findPlaces } from "./places.ts";
import { leaveOut } from "./work.ts";

/** A worktree as git lists it. The first one is the first folder of the repository. */
type Listed = RepositoryWorktree & {
	/** The first folder has no files of its own. */
	readonly isBare: boolean;

	/** Its folder is gone, or git did not finish it. No session can work there. */
	readonly isUnusable: boolean;
};

/** Why git locked a worktree that it is still making. */
const unfinished = "initializing";

/** Tells which repositories and worktrees there are, and what would be lost with one (D-0175). */
export const worktrees: Worktrees = {
	list: Effect.fnUntraced(function* (folder) {
		const places = yield* findPlaces(folder);

		// A repository can be there several times, with its first folder and with worktrees of it.
		const repositories = new Map(places.toReversed().map((place) => [place.first, place]));

		const described = yield* Effect.forEach(
			repositories.values(),
			(place) => {
				const hasProject = !place.folder.startsWith(`${folder}/`);
				const isOfProject = hasProject || isWithin(place.first, folder);

				return isOfProject ? describe(place, hasProject).pipe(places.length > 1 ? leaveOut : Effect.asSome) : none;
			},
			{ concurrency: "unbounded" },
		);

		const found = described.flatMap(Option.toArray);

		return { repositories: found.toSorted((one, other) => (nameOf(one.folder) < nameOf(other.folder) ? -1 : 1)) };
	}),

	check: ({ folder }) => Effect.map(findHolds(folder), (holds) => ({ holds })),
};

const none = Effect.succeed(Option.none());

const describe = Effect.fnUntraced(function* ({ folder }: Place, hasProject: boolean) {
	const [first, ...others] = parseWorktrees(yield* readGit(folder, ["worktree", "list", "--porcelain", "-z"]));

	const repository: ProjectRepository = {
		// A worktree has to stand for a first folder without files, because no session can work there.
		folder: first === undefined || first.isBare ? folder : first.folder,
		...(first?.branch !== undefined && { branch: first.branch }),
		...(hasProject && { hasProject }),
		worktrees: others
			.filter(({ isUnusable }) => !isUnusable)
			.map(({ folder, branch }) => {
				return { folder, ...(branch !== undefined && { branch }) };
			}),
	};

	return repository;
});

/** Reads the output of `worktree list --porcelain -z`, in which an empty part ends each worktree. */
export function parseWorktrees(output: string): Listed[] {
	return output
		.split("\0\0")
		.filter((record) => record !== "")
		.map((record) => {
			const fields = new Map(
				record.split("\0").map((line) => {
					const [name = ""] = line.split(" ", 1);

					return [name, line.slice(name.length + 1)] as const;
				}),
			);

			const branch = fields.get("branch")?.replace(/^refs\/heads\//, "");

			return {
				folder: fields.get("worktree") ?? "",
				...(branch !== undefined && { branch }),
				isBare: fields.has("bare"),
				isUnusable: fields.has("prunable") || fields.get("locked") === unfinished,
			};
		});
}
