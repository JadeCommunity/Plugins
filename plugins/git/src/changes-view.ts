import type { Base } from "./base.ts";
import type { WorkPlace } from "./work.ts";
import type { ChangedFile, ChangedFiles, ChangedRepository, ChangeMarks, Comparison } from "@jade/plugin-sdk/contract";
import type { ChangesView, Look } from "@jade/plugin-sdk/server";

import { Effect, Option } from "effect";

import { findBase } from "./base.ts";
import { readDifferences } from "./differences.ts";
import { readPatch } from "./patch.ts";
import { isWithin, nameOf } from "./paths.ts";
import { findWork, leaveOut } from "./work.ts";

/** The most files of a list. The host keeps as many. */
const listedFiles = 1000;

/** A repository, with whether the session works there. */
type Changed = {
	readonly repository: ChangedRepository;

	/** Whether the session has the folder for itself, or edited something in it. */
	readonly isOfSession: boolean;
};

/**
 * Makes the view of what changed where a session works, as git tells it (D-0175).
 *
 * The state is where each session works, which says who shares a folder, and what the files were compared with last.
 */
export function makeChangesView(): ChangesView {
	const sessions = new Map<string, ReadonlyArray<string>>();
	const bases = new Map<string, Base>();

	const describe = Effect.fnUntraced(function* (work: WorkPlace, { session, comparison }: Look) {
		const { place, references, status, edited } = work;
		const base = yield* findBase(place.folder, comparison, status, references);

		bases.set(keyOf(place.folder, comparison), base);

		const files = yield* readDifferences(place.folder, base, status);
		const isWorktree = place.folder !== place.first;
		const isShared = !isWorktree || isUsedByAnother(sessions, session, place.folder);

		const isEdited = ({ path, oldPath }: ChangedFile) => {
			return !isShared || edited.has(path) || (oldPath !== undefined && edited.has(oldPath));
		};

		const ofSession = listOf(files.filter(isEdited));

		const repository: ChangedRepository = {
			folder: place.folder,
			name: nameOf(place.first).replace(/\.git$/, ""),
			...(status.branch !== undefined && { branch: status.branch }),
			...(isWorktree && { isWorktree }),
			comparedWith: base.name,
			edited: ofSession,
			...(isShared && { others: listOf(files.filter((file) => !isEdited(file))) }),
		};

		const changed: Changed = { repository, isOfSession: !isShared || ofSession.count > 0 };

		return changed;
	});

	return {
		look: Effect.fnUntraced(function* (look) {
			const work = yield* findWork(look.folder, look.edited);
			const edited = work.filter((place) => place.edited.size > 0).map(({ place }) => place.folder);

			sessions.set(look.session, [look.folder, ...edited]);

			const described = yield* Effect.forEach(
				work,
				(place) => {
					// As with the state of a place, one of several can be left out.
					return describe(place, look).pipe(work.length > 1 ? leaveOut : Effect.asSome);
				},
				{ concurrency: "unbounded" },
			);

			const changed = described.flatMap(Option.toArray);

			if (changed.length === 0) return { repositories: [] };

			return { marks: marksOf(changed), repositories: changed.toSorted(compare).map(({ repository }) => repository) };
		}),

		readFile: Effect.fnUntraced(function* (request) {
			const { repository, comparison } = request;
			const known = bases.get(keyOf(repository, comparison));

			return yield* readPatch(request, known?.commit);
		}),
	};
}

/**
 * Whether another session works in a worktree: it runs there, or its agent edited a file there. The first folder of a
 * repository always counts as shared, because the person works in it too.
 */
function isUsedByAnother(
	sessions: ReadonlyMap<string, ReadonlyArray<string>>,
	session: string,
	worktree: string,
): boolean {
	return [...sessions].some(([other, folders]) => {
		return other !== session && folders.some((folder) => isWithin(folder, worktree));
	});
}

function keyOf(folder: string, comparison: Comparison): string {
	return `${comparison} ${folder}`;
}

function listOf(files: ReadonlyArray<ChangedFile>): ChangedFiles {
	return { files: files.slice(0, listedFiles), count: files.length, ...linesOf(files) };
}

function linesOf(
	counted: ReadonlyArray<{ readonly linesAdded: number; readonly linesRemoved: number }>,
): Pick<ChangeMarks, "linesAdded" | "linesRemoved"> {
	return {
		linesAdded: counted.reduce((sum, { linesAdded }) => sum + linesAdded, 0),
		linesRemoved: counted.reduce((sum, { linesRemoved }) => sum + linesRemoved, 0),
	};
}

/** What the list of the sessions shows: the branch for one place, and otherwise how many worktrees there are. */
function marksOf(changed: ReadonlyArray<Changed>): ChangeMarks {
	const ofSession = changed.filter(({ isOfSession }) => isOfSession).map(({ repository }) => repository);
	const worktrees = ofSession.filter(({ isWorktree }) => isWorktree).length;
	const branch = ofSession.length === 1 ? ofSession[0]?.branch : undefined;

	return {
		...linesOf(ofSession.map(({ edited }) => edited)),
		...(branch !== undefined && { branch }),
		...(worktrees > 0 && { worktrees }),
	};
}

/** The places where the session works come first, then those where something else changed, each by its name. */
function compare(one: Changed, other: Changed): number {
	const rankOf = ({ isOfSession, repository }: Changed) => {
		if (isOfSession) return 0;

		return repository.others?.count === 0 ? 2 : 1;
	};

	const difference = rankOf(one) - rankOf(other);

	if (difference !== 0) return difference;

	return one.repository.name < other.repository.name ? -1 : 1;
}
