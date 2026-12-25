import type { Count } from "../context-count.ts";
import type { ConversationMessage, MessageOf } from "../messages.ts";
import type { Commands } from "./commands.ts";
import type { Configuration } from "./configuration.ts";

import { Session } from "@jade/plugin-sdk/server";
import { Context, Effect, Layer, Option, Ref } from "effect";

import { countOf, emptyCount, partsOf, totalOf, withMessage } from "../context-count.ts";

type Compaction = NonNullable<MessageOf<"compaction_end">["result"]>;

type Parts = {
	readonly configuration: Configuration;
	readonly commands: Commands;

	/** Whether the session goes on from one that Pi has in its files. */
	readonly resumes: boolean;
};

/**
 * What a session uses: the tokens in its context, with what they are, and what it cost.
 *
 * It counts each message as it comes and keeps none. Two times it has to ask Pi for every message that the context holds:
 * when a session resumes, and after a compaction. Until the answer comes, the usage has no parts.
 */
export class ContextUsage extends Context.Service<
	ContextUsage,
	{
		/** Asks Pi for what it needs to go on, when the session resumes. */
		readonly start: Effect.Effect<void>;

		/** Takes the cost of the session so far. */
		readonly onCost: (cost: number) => Effect.Effect<void>;

		/** Takes every message that the context holds. */
		readonly onContext: (messages: ReadonlyArray<ConversationMessage>) => Effect.Effect<void>;

		/** Takes a message that came to the context. An answer of the model publishes the usage. */
		readonly onMessage: (message: ConversationMessage) => Effect.Effect<void>;

		/** Pi put a summary in the place of the older messages. */
		readonly onCompaction: (compaction: Compaction) => Effect.Effect<void>;
	}
>()("@jade/pi/session/ContextUsage") {
	public static readonly layer = ({ configuration, commands, resumes }: Parts) => {
		return Layer.effect(
			ContextUsage,
			Effect.gen(function* () {
				const session = yield* Session;

				/** The count of the context, or nothing while Pi has not said what it holds. */
				const count = yield* Ref.make<Option.Option<Count>>(resumes ? Option.none() : Option.some(emptyCount));

				/** The tokens that Pi says a compaction left. They hold until the next answer of the model. */
				const compacted = yield* Ref.make<number | undefined>(undefined);

				/** What the session cost so far, in dollars. */
				const cost = yield* Ref.make(0);

				const publish = Effect.fnUntraced(function* (usedTokens: number) {
					const amount = yield* Ref.get(cost);

					const parts = Option.match(yield* Ref.get(count), {
						onNone: () => [],
						onSome: (known) => partsOf(known, usedTokens),
					});

					yield* session.publish({
						kind: "session/usage",
						usage: {
							usedTokens,
							contextWindow: yield* configuration.contextWindow,
							cost: amount > 0 ? { amount, currency: "USD" } : undefined,
							parts,
						},
					});
				});

				return ContextUsage.of({
					start: Effect.gen(function* () {
						if (!resumes) return;

						yield* commands.send("get_session_stats");
						yield* commands.send("get_messages");
					}),

					onCost: (amount) => Ref.set(cost, amount),

					onContext: Effect.fnUntraced(function* (messages) {
						const counted = countOf(messages);
						const total = totalOf(counted) ?? (yield* Ref.get(compacted));

						yield* Ref.set(count, Option.some(counted));

						if (total !== undefined) yield* publish(total);
					}),

					onMessage: Effect.fnUntraced(function* (message) {
						yield* Ref.update(
							count,
							Option.map((known) => withMessage(known, message)),
						);

						const { totalTokens = 0, cost: messageCost } = message.usage ?? {};

						// A message without tokens, such as one that failed, says nothing new.
						if (message.role !== "assistant" || totalTokens === 0) return;

						yield* Ref.set(compacted, undefined);
						yield* Ref.update(cost, (last) => last + (messageCost?.total ?? 0));
						yield* publish(totalTokens);
					}),

					onCompaction: Effect.fnUntraced(function* ({ estimatedTokensAfter, usage }) {
						yield* Ref.set(count, Option.none());
						yield* Ref.set(compacted, estimatedTokensAfter ?? undefined);
						yield* Ref.update(cost, (last) => last + (usage?.cost?.total ?? 0));
						yield* commands.send("get_messages");
					}),
				});
			}),
		);
	};
}
