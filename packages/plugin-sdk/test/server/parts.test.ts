import { expect, test } from "bun:test";

import { Context, Effect, Layer, Ref } from "effect";

import { Session, withParts } from "../../src/server/index.ts";
import { say, serverWith, sessionWith, start, written } from "./support.ts";

/** What happened to the parts of the sessions, in order. */
const events: string[] = [];

/** A part that counts, and says when it starts and ends. */
class Counter extends Context.Service<Counter, { readonly next: Effect.Effect<number> }>()("test/Counter") {
	public static readonly layer = Layer.effect(
		Counter,
		Effect.gen(function* () {
			const { identifier } = yield* Session;
			const last = yield* Ref.make(0);

			yield* Effect.acquireRelease(
				Effect.sync(() => void events.push(`${identifier} starts`)),
				() => Effect.sync(() => void events.push(`${identifier} ends`)),
			);

			return Counter.of({ next: Ref.updateAndGet(last, (count) => count + 1) });
		}),
	);
}

const counting = serverWith(() => {
	const session = Effect.gen(function* () {
		const { send } = yield* Session;
		const counter = yield* Counter;

		return sessionWith({ onMessage: () => Effect.flatMap(counter.next, send) });
	});

	return withParts(session, Counter.layer);
});

test("each session has parts of its own, which end with it", async () => {
	await start(counting, "one");
	await start(counting, "two");

	expect(await counting.driver.onOutput("one", say("a"))).toEqual([written("1")]);
	expect(await counting.driver.onOutput("one", say("a"))).toEqual([written("2")]);
	expect(await counting.driver.onOutput("two", say("a"))).toEqual([written("1")]);
	expect(events).toEqual(["one starts", "two starts"]);

	await counting.driver.onExit("one", 0);

	expect(events).toEqual(["one starts", "two starts", "one ends"]);
	expect(await counting.driver.onOutput("two", say("a"))).toEqual([written("2")]);
});
