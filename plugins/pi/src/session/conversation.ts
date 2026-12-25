import type { ConversationMessage, Usage } from "../messages.ts";
import type { Configuration } from "./configuration.ts";
import type { Notices } from "./notices.ts";
import type { StopReason } from "@jade/plugin-sdk/contract";

import { Session } from "@jade/plugin-sdk/server";
import { Clock, Effect, Option, Ref } from "effect";

import { messageContent } from "../content.ts";

/** The messages of the assistant. */
export type Conversation = Effect.Success<ReturnType<typeof makeConversation>>;

/** How the last message of the assistant ended: its stop reason as Pi names it, and its error. */
type Ending = { readonly stopReason?: string | null | undefined; readonly error?: string | null | undefined };

/** Makes the messages of the assistant in a session, with its usage and its errors. */
export const makeConversation = Effect.fnUntraced(function* (configuration: Configuration, notices: Notices) {
	const session = yield* Session;

	/** The identifier of the message that streams now. */
	const streaming = yield* Ref.make(Option.none<string>());

	const ending = yield* Ref.make<Ending>({});

	/** What the session cost so far, in dollars. */
	const cost = yield* Ref.make(0);

	/** The usage of the session after a message. A message without tokens, such as one that failed, says nothing new. */
	const publishUsage = Effect.fnUntraced(function* ({ totalTokens = 0, cost: messageCost }: Usage) {
		if (totalTokens === 0) return;

		const amount = yield* Ref.updateAndGet(cost, (last) => last + (messageCost?.total ?? 0));

		yield* session.publish({
			kind: "session/usage",
			usage: {
				usedTokens: totalTokens,
				contextWindow: yield* configuration.contextWindow,
				cost: amount > 0 ? { amount, currency: "USD" } : undefined,
			},
		});
	});

	/** When the thought started whose text has not come yet, in milliseconds since the Unix epoch. */
	const thinkingSince = yield* Ref.make<number | undefined>(undefined);

	return {
		start: Effect.fnUntraced(function* (message: ConversationMessage) {
			if (message.role !== "assistant") return;

			yield* Ref.set(streaming, Option.some(identifierOf(message)));
			yield* Ref.set(thinkingSince, undefined);
			yield* Ref.set(ending, {});
		}),

		/**
		 * The model started to think. A provider can hold the text back and give it at once at the end, so the first piece of
		 * the thought says when it started.
		 */
		startThought: Effect.flatMap(Clock.currentTimeMillis, (now) => Ref.set(thinkingSince, now)),

		/** Publishes a piece of the message that streams. */
		publishPiece: Effect.fnUntraced(function* (type: "text" | "thinking", text: string) {
			const message = yield* Ref.get(streaming);

			if (Option.isNone(message)) return;

			const startedAt = type === "thinking" ? yield* Ref.getAndSet(thinkingSince, undefined) : undefined;

			yield* session.publish({
				kind: "session/messageChunk",
				message: message.value,
				role: "assistant",
				content: type === "thinking" ? { type, text, startedAt } : { type, text },
			});
		}),

		/**
		 * The end of a message has its whole content, which replaces what the pieces built. The messages of the person and
		 * the results of tools need no update: the host has the prompt, and the tool calls carry their results.
		 */
		end: Effect.fnUntraced(function* (message: ConversationMessage) {
			if (message.role !== "assistant") return;

			const started = yield* Ref.getAndSet(streaming, Option.none());
			const content = messageContent(message.content);

			if (content.length > 0) {
				yield* session.publish({
					kind: "session/message",
					message: Option.getOrElse(started, () => identifierOf(message)),
					role: "assistant",
					content,
				});
			}

			if (message.usage) yield* publishUsage(message.usage);

			yield* Ref.set(ending, {
				stopReason: message.stopReason,
				error: message.stopReason === "error" ? message.errorMessage : undefined,
			});
		}),

		/** Shows the error of the last message, once. It waits until Pi gives up, because Pi retries. */
		showError: Effect.gen(function* () {
			const { error } = yield* Ref.getAndUpdate(ending, ({ stopReason }) => ({ stopReason }));

			if (error !== undefined && error !== null) yield* notices.show(error);
		}),

		/** Why the turn ends that Pi settled without a cancellation. */
		stopReason: Effect.map(Ref.get(ending), ({ stopReason }): StopReason => {
			return stopReason === "length" ? "limitReached" : "turnEnded";
		}),

		/** Forgets what belongs to the turn. */
		reset: Effect.andThen(Ref.set(streaming, Option.none()), Ref.set(ending, {})),
	};
});

/** Pi gives messages no identifier. The time of a message names it, and stays the same when the session resumes. */
function identifierOf({ timestamp = 0 }: ConversationMessage): string {
	return `assistant-${timestamp}`;
}
