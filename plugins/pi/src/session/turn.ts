import type { StopReason } from "@jade/plugin-sdk/contract";

import { Session } from "@jade/plugin-sdk/server";
import { Context, Effect, Layer, Ref } from "effect";

/** The turn of a session. The host starts it when it sends a prompt, and the driver ends it. */
export class Turn extends Context.Service<
	Turn,
	{
		readonly start: Effect.Effect<void>;

		/** Ends the turn, when one runs. A turn that failed has no reason. */
		readonly end: (reason: StopReason | undefined) => Effect.Effect<void>;

		/** Ends the turn of a prompt that Pi never got. */
		readonly endWithoutRun: Effect.Effect<void>;

		/** Says that the person has to sign in to Pi. The host ends the turn and the process for it. */
		readonly endForSignIn: (hint: string) => Effect.Effect<void>;
	}
>()("@jade/pi/session/Turn") {
	public static readonly layer = Layer.effect(
		Turn,
		Effect.gen(function* () {
			const session = yield* Session;
			const running = yield* Ref.make(false);
			const stop = Ref.set(running, false);

			return Turn.of({
				start: Ref.set(running, true),

				end: Effect.fnUntraced(function* (reason) {
					if (yield* Ref.getAndSet(running, false)) yield* session.endTurn(reason);
				}),

				endWithoutRun: Effect.andThen(stop, session.endTurn("cancelled")),
				endForSignIn: (hint) => Effect.andThen(stop, session.requireSignIn(hint)),
			});
		}),
	);
}
