import type { Place } from "./places.ts";
import type { References } from "./references.ts";
import type { Status } from "./status.ts";
import type { BackgroundPrograms } from "@jade/plugin-sdk/server";

import { Effect, Option } from "effect";

import { behindLink, folderOf, isWithin } from "./paths.ts";
import { findPlaces, isPlace, locate } from "./places.ts";
import { readReferences } from "./references.ts";
import { readStatus } from "./status.ts";

/** How many programs of one look git runs side by side. The host runs 4, and the others wait there. */
const atOnce = 8;

/** How many folders a look asks about that no known place has. */
const askedFolders = 20;

/** A place with what git says about it, and what the agent of the session edited there. */
export type WorkPlace = {
	readonly place: Place;
	readonly references: References;
	readonly status: Status;

	/** The paths in the place that the agent said it edited. */
	readonly edited: ReadonlySet<string>;
};

/**
 * Finds where a session works: the places of its folder, those in which its agent edited a file, and the submodules in
 * which something changed.
 */
export const findWork = Effect.fnUntraced(function* (folder: string, edited: ReadonlyArray<string>) {
	const places = new Places();
	const found = yield* findPlaces(folder);

	/** One of several places can be left out, and without the only one there is no answer. */
	const inspect = (some: ReadonlyArray<Place>) => {
		return Effect.forEach(some, (place) => places.inspect(place, found.length === 1 && place === found[0]), {
			concurrency: atOnce,
			discard: true,
		});
	};

	yield* inspect(found);

	// The first look at a place can show others, such as a submodule, and an edited file can be in one of those.
	yield* places.assign(edited);
	yield* inspect(places.open());

	return places.all();
});

/** Goes on without a repository that git cannot read, and says so in the log. */
export function leaveOut<Value, Services>(
	reading: Effect.Effect<Value, Error, Services>,
): Effect.Effect<Option.Option<Value>, never, Services> {
	return reading.pipe(
		Effect.asSome,
		Effect.catch((error) => {
			return Effect.as(Effect.logWarning(`A repository is left out: ${error.message}`), Option.none());
		}),
	);
}

/** The places that one look knows. */
class Places {
	readonly #inspected = new Map<string, Omit<WorkPlace, "edited">>();

	/** Where a repository can be that nothing asked about yet. A worktree is known with its repository. */
	readonly #candidates = new Map<string, Place | undefined>();

	readonly #edited = new Map<string, Set<string>>();
	readonly #references = new Map<string, References>();

	/** The folders that are in no repository. */
	readonly #outside = new Set<string>();

	/** The folders that are gone, or that no plugin may see. */
	readonly #refused = new Set<string>();

	/** Asks git about a place. One that cannot be read fails the look only when the session needs it. */
	public inspect(place: Place, isEssential: boolean): Effect.Effect<void, Error, BackgroundPrograms> {
		const reading = Effect.all([this.#referencesOf(place), readStatus(place.folder)], { concurrency: "unbounded" });

		return reading.pipe(
			Effect.map(([references, status]) => this.#add(place, references, status)),
			isEssential ? Effect.asSome : leaveOut,
			Effect.asVoid,
		);
	}

	/** Finds the place of each file that the agent edited. */
	public assign = Effect.fnUntraced(
		function* (this: Places, edited: ReadonlyArray<string>) {
			let asked = 0;

			for (const path of edited) {
				if (this.#take(path)) continue;

				// The folder of a file can be gone, and then one above it is asked.
				for (let folder = folderOf(path); folder !== "/" && asked < askedFolders; folder = folderOf(folder)) {
					// What holds a folder without a repository has none either.
					if ([...this.#outside].some((outside) => isWithin(outside, folder))) break;

					if (this.#refused.has(folder)) continue;

					asked += 1;

					const location = yield* locate(folder);

					if (isPlace(location)) {
						this.#candidates.set(location.folder, location);
						this.#take(path);
						break;
					}

					(location === "outside" ? this.#outside : this.#refused).add(folder);
				}
			}

			for (const [folder, place] of this.#candidates) {
				if (place !== undefined || !this.#edited.has(folder)) continue;

				const location = yield* locate(folder);

				if (isPlace(location)) this.#candidates.set(folder, location);
			}
		}.bind(this),
	);

	/** The places with edited files that git was not asked about. */
	public open(): Place[] {
		return [...this.#candidates].flatMap(([folder, place]) => {
			return place === undefined || this.#inspected.has(folder) || !this.#edited.has(folder) ? [] : [place];
		});
	}

	public all(): WorkPlace[] {
		return [...this.#inspected.values()].map((known) => {
			return { ...known, edited: this.#edited.get(known.place.folder) ?? new Set() };
		});
	}

	/** The worktrees of a repository share their branches, so git is asked once. */
	#referencesOf({ first, folder }: Place) {
		const known = this.#references.get(first);

		return known === undefined ? readReferences(folder) : Effect.succeed(known);
	}

	#add(place: Place, references: References, status: Status): void {
		this.#inspected.set(place.folder, { place, references, status });
		this.#references.set(place.first, references);
		this.#candidates.set(place.folder, place);

		for (const folder of references.worktrees) this.#consider(folder, { folder, first: place.first });

		for (const path of [...status.submodules, ...status.nested]) this.#consider(`${place.folder}/${path}`, undefined);

		// What changed in a submodule shows even when nobody knows who did it.
		for (const path of status.submodules) this.#edited.set(`${place.folder}/${path}`, new Set());
	}

	#consider(folder: string, place: Place | undefined): void {
		if (this.#candidates.get(folder) === undefined) this.#candidates.set(folder, place);
	}

	/** Notes an edited file at the innermost place that it is in. Says whether there is one. */
	#take(path: string): boolean {
		for (const known of [path, behindLink(path)]) {
			if (known === undefined) continue;

			const [innermost] = [...this.#candidates.keys()]
				.filter((folder) => known !== folder && isWithin(known, folder))
				.toSorted((one, other) => other.length - one.length);

			if (innermost === undefined) continue;

			const edited = this.#edited.get(innermost) ?? new Set();

			edited.add(known.slice(innermost.length + 1));
			this.#edited.set(innermost, edited);

			return true;
		}

		return false;
	}
}
