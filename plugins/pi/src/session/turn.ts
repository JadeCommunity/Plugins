import type { StopReason } from "@jade/plugin-sdk/contract";

import { Session } from "@jade/plugin-sdk/server";
import { Effect, Ref } from "effect";

/** The turn of a session. */
export type Turn = Effect.Success<typeof makeTurn>;

/** Makes the turn of a session. The host starts it when it sends a prompt, and the driver ends it. */
export const makeTurn = Effect.gen(function* () {
	const session = yield* Session;
	const running = yield* Ref.make(false);

	return {
		start: Ref.set(running, true),

		/** Ends the turn, when one runs. */
		end: Effect.fnUntraced(function* (reason: StopReason) {
			if (yield* Ref.getAndSet(running, false)) yield* session.endTurn(reason);
		}),

		/** Ends the turn of a prompt that Pi never got. */
		endWithoutRun: Effect.andThen(Ref.set(running, false), session.endTurn("cancelled")),

		/** Says that the person has to sign in to Pi. The host ends the turn and the process for it. */
		endForSignIn: Effect.fnUntraced(function* (hint: string) {
			yield* Ref.set(running, false);
			yield* session.requireSignIn(hint);
		}),
	};
});
