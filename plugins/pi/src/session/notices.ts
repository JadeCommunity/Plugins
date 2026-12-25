import { Session } from "@jade/plugin-sdk/server";
import { Clock, Context, Effect, Layer, Ref } from "effect";

/**
 * The texts that the driver shows by itself: messages of the agent in the transcript, for what the session model has no
 * place for, such as the error of Pi.
 */
export class Notices extends Context.Service<Notices, { readonly show: (text: string) => Effect.Effect<void> }>()(
	"@jade/pi/session/Notices",
) {
	public static readonly layer = Layer.effect(
		Notices,
		Effect.gen(function* () {
			const session = yield* Session;
			const lastNumber = yield* Ref.make(0);

			// The time tells this process from the earlier ones of the same session, so that no identifier comes twice.
			const run = yield* Clock.currentTimeMillis;

			return Notices.of({
				show: Effect.fnUntraced(function* (text) {
					const number = yield* Ref.updateAndGet(lastNumber, (last) => last + 1);

					yield* session.publish({
						kind: "session/message",
						message: `error-${run}-${number}`,
						role: "assistant",
						content: [{ type: "text", text }],
					});
				}),
			});
		}),
	);
}
