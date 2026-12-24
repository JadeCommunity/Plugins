import { Session } from "@jade/plugin-sdk/server";
import { Clock, Effect, Ref } from "effect";

/** The texts that the driver shows by itself. */
export type Notices = Effect.Success<typeof makeNotices>;

/**
 * Makes the notices of a session: messages of the agent in the transcript, for what the session model has no place for,
 * such as the error of Pi.
 *
 * The time tells this process from the earlier ones of the same session, so that no identifier comes twice.
 */
export const makeNotices = Effect.gen(function* () {
	const session = yield* Session;
	const run = yield* Clock.currentTimeMillis;
	const lastNumber = yield* Ref.make(0);

	return {
		show: Effect.fnUntraced(function* (text: string) {
			const number = yield* Ref.updateAndGet(lastNumber, (last) => last + 1);

			yield* session.publish({
				kind: "session/message",
				message: `error-${run}-${number}`,
				role: "assistant",
				content: [{ type: "text", text }],
			});
		}),
	};
});
