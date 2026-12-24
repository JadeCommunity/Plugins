import { Effect, Option } from "effect";

/** Values by their identifiers, such as the requests that wait for an answer. */
export const makeEntries = Effect.fnUntraced(function* <Value>() {
	const entries = yield* Effect.sync(() => new Map<string, Value>());

	const find = (identifier: string) => Effect.sync(() => Option.fromUndefinedOr(entries.get(identifier)));

	return {
		find,

		set: (identifier: string, value: Value) => Effect.sync(() => void entries.set(identifier, value)),

		/** Gives the value and removes it. */
		take: (identifier: string) => Effect.tap(find(identifier), () => Effect.sync(() => entries.delete(identifier))),

		/** Removes every value, and gives the identifiers that had one, in alphabetical order. */
		clear: Effect.sync(() => {
			const identifiers = [...entries.keys()].sort();

			entries.clear();

			return identifiers;
		}),
	};
});
