import type { PiMessage } from "./messages.ts";
import type { JsonValue, OfferRun } from "@jade/plugin-sdk/server";

import { Listing } from "@jade/plugin-sdk/server";
import { Clock, Effect, Option } from "effect";

import { walkModels } from "./model-walk.ts";

/** How long the walk through the models can take, in milliseconds. It takes 1 s for 500 models. */
const patience = 10_000;

/**
 * Lists the models of Pi before any session exists, with the thinking levels of each one and the level that a session
 * gets when the person picks none.
 *
 * `--no-session` keeps Pi from writing the file of a session.
 */
export const offer = Effect.fnUntraced(function* () {
	const clock = yield* Clock.Clock;
	const end = clock.currentTimeMillisUnsafe() + patience;
	const walk = walkModels(() => clock.currentTimeMillisUnsafe() > end);

	let answers: unknown[] = [];
	let sent = commandsIn(walk.next([]));

	const onMessage = Effect.fnUntraced(function* (message: PiMessage) {
		if (message.type !== "response") return Option.none();

		answers.push(message.data);

		if (answers.length < sent.length) return Option.none();

		const step = walk.next(answers);

		if (step.done) return Option.some({ models: step.value });

		answers = [];
		sent = step.value;

		const listing = yield* Listing;

		yield* Effect.forEach(sent, listing.send, { discard: true });

		return Option.none();
	});

	const run: OfferRun<PiMessage> = {
		arguments: ["--mode", "rpc", "--no-session"],
		messages: sent,
		onMessage,
	};

	return run;
});

function commandsIn(step: IteratorResult<ReadonlyArray<JsonValue>>): ReadonlyArray<JsonValue> {
	return step.done ? [] : step.value;
}
