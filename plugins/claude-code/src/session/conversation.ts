import type { MessageOf, RequestUsage } from "../messages.ts";
import type { ContentBlock } from "@jade/plugin-sdk/contract";

import { Session } from "@jade/plugin-sdk/server";
import { Clock, Context, Effect, Layer, Ref } from "effect";

import { messageContent, pieceContent } from "../content.ts";
import { ToolCalls } from "./tool-calls.ts";

/** The messages of the model, which call its tools. */
export class Conversation extends Context.Service<
	Conversation,
	{
		/** The tokens that the context held after the last request to the model. */
		readonly contextTokens: Effect.Effect<number | undefined>;

		/** Publishes a piece of the message that streams. The whole block that follows replaces what the pieces built. */
		readonly onPiece: (message: MessageOf<"stream_event">) => Effect.Effect<void>;

		/** Publishes the next blocks of a message with those before them, because an update replaces the whole content. */
		readonly onBlocks: (message: MessageOf<"assistant">) => Effect.Effect<void>;

		/** Forgets the messages of the turn. */
		readonly close: Effect.Effect<void>;
	}
>()("@jade/claude-code/session/Conversation") {
	public static readonly layer = Layer.effect(
		Conversation,
		Effect.gen(function* () {
			const session = yield* Session;
			const toolCalls = yield* ToolCalls;

			/** The identifier of the message that streams now. */
			const streaming = yield* Ref.make<string | undefined>(undefined);

			/** When the thought started whose text has not come yet, in milliseconds since the Unix epoch. */
			const thinkingSince = yield* Ref.make<number | undefined>(undefined);

			/** The text and the thinking of each message of the turn. */
			const contents = new Map<string, ReadonlyArray<ContentBlock>>();

			const contextTokens = yield* Ref.make<number | undefined>(undefined);

			return Conversation.of({
				contextTokens: Ref.get(contextTokens),

				onPiece: Effect.fnUntraced(function* ({ event }) {
					if (event.type === "message_start") return yield* Ref.set(streaming, event.message.id ?? undefined);

					// Claude Code can hold the text of a thought back, so the first piece of it says when the thought started.
					if (event.type === "content_block_start") {
						const isThought = event.content_block.type === "thinking";

						return yield* Ref.set(thinkingSince, isThought ? yield* Clock.currentTimeMillis : undefined);
					}

					if (event.type !== "content_block_delta") return;

					const message = yield* Ref.get(streaming);
					const piece = pieceContent(event.delta);

					if (message === undefined || piece === undefined) return;

					const startedAt = yield* Ref.getAndSet(thinkingSince, undefined);
					const content = piece.type === "thinking" ? { ...piece, startedAt } : piece;

					yield* session.publish({ kind: "session/messageChunk", message, role: "assistant", content });
				}),

				onBlocks: Effect.fnUntraced(function* ({ message: { id, content = [], usage } }) {
					const tokens = tokensOf(usage);

					// A message that Claude Code wrote itself, and not the model, has no tokens.
					if (tokens > 0) yield* Ref.set(contextTokens, tokens);

					const message = id ?? "message";
					const added = messageContent(content);

					if (added.length > 0) {
						const blocks = [...(contents.get(message) ?? []), ...added];

						contents.set(message, blocks);
						yield* session.publish({ kind: "session/message", message, role: "assistant", content: blocks });
					}

					yield* toolCalls.start(content);
				}),

				close: Effect.andThen(
					Ref.set(streaming, undefined),
					Effect.sync(() => contents.clear()),
				),
			});
		}),
	);
}

function tokensOf(usage: RequestUsage | null | undefined): number {
	const { input_tokens, cache_creation_input_tokens, cache_read_input_tokens, output_tokens } = usage ?? {};

	return [input_tokens, cache_creation_input_tokens, cache_read_input_tokens, output_tokens].reduce<number>(
		(sum, count) => sum + (count ?? 0),
		0,
	);
}
