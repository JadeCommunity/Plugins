import type { ConversationMessage } from "../messages.ts";
import type { StopReason } from "@jade/plugin-sdk/contract";

import { Session } from "@jade/plugin-sdk/server";
import { Clock, Context, Effect, Layer, Ref } from "effect";

import { messageContent } from "../content.ts";
import { Notices } from "./notices.ts";

/** How the last message of the assistant ended: its stop reason as Pi names it, and its error. */
type Ending = { readonly stopReason?: string | null | undefined; readonly error?: string | null | undefined };

/** The messages of the assistant in a session, with its errors. */
export class Conversation extends Context.Service<
	Conversation,
	{
		readonly start: (message: ConversationMessage) => Effect.Effect<void>;

		/**
		 * The model started to think. A provider can hold the text back and give it at once at the end, so the first piece of
		 * the thought says when it started.
		 */
		readonly startThought: Effect.Effect<void>;

		/** Publishes a piece of the message that streams. */
		readonly publishPiece: (type: "text" | "thinking", text: string) => Effect.Effect<void>;

		/**
		 * The end of a message has its whole content, which replaces what the pieces built. The messages of the person and
		 * the results of tools need no update: the host has the prompt, and the tool calls carry their results.
		 */
		readonly end: (message: ConversationMessage) => Effect.Effect<void>;

		/** Shows the error of the last message, once. It waits until Pi gives up, because Pi retries. */
		readonly showError: Effect.Effect<void>;

		/**
		 * Why the turn ends that Pi settled without a cancellation. Nothing for a turn whose last message failed, after which
		 * the host sends no prompt that waits (T-0021).
		 */
		readonly stopReason: Effect.Effect<StopReason | undefined>;

		/** Forgets what belongs to the turn. */
		readonly reset: Effect.Effect<void>;
	}
>()("@jade/pi/session/Conversation") {
	public static readonly layer = Layer.effect(
		Conversation,
		Effect.gen(function* () {
			const session = yield* Session;
			const notices = yield* Notices;

			/** The identifier of the message that streams now. */
			const streaming = yield* Ref.make<string | undefined>(undefined);

			const ending = yield* Ref.make<Ending>({});

			/** When the thought started whose text has not come yet, in milliseconds since the Unix epoch. */
			const thinkingSince = yield* Ref.make<number | undefined>(undefined);

			return Conversation.of({
				start: Effect.fnUntraced(function* (message) {
					if (message.role !== "assistant") return;

					yield* Ref.set(streaming, identifierOf(message));
					yield* Ref.set(thinkingSince, undefined);
					yield* Ref.set(ending, {});
				}),

				startThought: Effect.flatMap(Clock.currentTimeMillis, (now) => Ref.set(thinkingSince, now)),

				publishPiece: Effect.fnUntraced(function* (type, text) {
					const message = yield* Ref.get(streaming);

					if (message === undefined) return;

					const startedAt = type === "thinking" ? yield* Ref.getAndSet(thinkingSince, undefined) : undefined;
					const content = type === "thinking" ? { type, text, startedAt } : { type, text };

					yield* session.publish({ kind: "session/messageChunk", message, role: "assistant", content });
				}),

				end: Effect.fnUntraced(function* (ended) {
					if (ended.role !== "assistant") return;

					const message = (yield* Ref.getAndSet(streaming, undefined)) ?? identifierOf(ended);
					const content = messageContent(ended.content);
					const { stopReason, errorMessage } = ended;

					if (content.length > 0)
						yield* session.publish({ kind: "session/message", message, role: "assistant", content });

					yield* Ref.set(ending, { stopReason, error: stopReason === "error" ? errorMessage : undefined });
				}),

				showError: Effect.gen(function* () {
					const { error } = yield* Ref.getAndUpdate(ending, ({ stopReason }) => ({ stopReason }));

					if (error != null) yield* notices.show(error);
				}),

				stopReason: Effect.map(Ref.get(ending), ({ stopReason }) => {
					if (stopReason === "error") return undefined;

					return stopReason === "length" ? "limitReached" : "turnEnded";
				}),

				reset: Effect.andThen(Ref.set(streaming, undefined), Ref.set(ending, {})),
			});
		}),
	);
}

/** Pi gives messages no identifier. The time of a message names it, and stays the same when the session resumes. */
function identifierOf({ timestamp = 0 }: ConversationMessage): string {
	return `assistant-${timestamp}`;
}
