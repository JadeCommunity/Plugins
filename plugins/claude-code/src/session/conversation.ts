import type { MessageOf, RequestUsage } from "../messages.ts";
import type { ToolCalls } from "./tool-calls.ts";
import type { ContentBlock } from "@jade/plugin-sdk/contract";

import { Session } from "@jade/plugin-sdk/server";
import { Clock, Effect, Option, Ref } from "effect";

import { messageContent, pieceContent } from "../content.ts";
import { makeEntries } from "./entries.ts";

/** The messages of the model. */
export type Conversation = Effect.Success<ReturnType<typeof makeConversation>>;

/** Makes the messages of the model in a session, which call its tools. */
export const makeConversation = Effect.fnUntraced(function* (toolCalls: ToolCalls) {
	const session = yield* Session;

	/** The identifier of the message that streams now. */
	const streaming = yield* Ref.make(Option.none<string>());

	/** When the thought started whose text has not come yet, in milliseconds since the Unix epoch. */
	const thinkingSince = yield* Ref.make<number | undefined>(undefined);

	/** The text and the thinking of each message of the turn. */
	const contents = yield* makeEntries<ReadonlyArray<ContentBlock>>();

	/** The tokens that the context held after the last request to the model. */
	const contextTokens = yield* Ref.make<number | undefined>(undefined);

	return {
		contextTokens: Ref.get(contextTokens),

		/** Publishes a piece of the message that streams. The whole block that follows replaces what the pieces built. */
		onPiece: Effect.fnUntraced(function* ({ event }: MessageOf<"stream_event">) {
			if (event.type === "message_start") return yield* Ref.set(streaming, Option.fromNullOr(event.message.id ?? null));

			// Claude Code can hold the text of a thought back, so the first piece of it says when the thought started.
			if (event.type === "content_block_start") {
				const isThought = event.content_block.type === "thinking";

				return yield* Ref.set(thinkingSince, isThought ? yield* Clock.currentTimeMillis : undefined);
			}

			if (event.type !== "content_block_delta") return;

			const message = yield* Ref.get(streaming);
			const piece = pieceContent(event.delta);

			if (Option.isNone(message) || piece === undefined) return;

			const startedAt = yield* Ref.getAndSet(thinkingSince, undefined);
			const content = piece.type === "thinking" ? { ...piece, startedAt } : piece;

			yield* session.publish({ kind: "session/messageChunk", message: message.value, role: "assistant", content });
		}),

		/** Publishes the next blocks of a message with those before them, because an update replaces the whole content. */
		onBlocks: Effect.fnUntraced(function* ({ message: { id, content = [], usage } }: MessageOf<"assistant">) {
			const tokens = tokensOf(usage);

			// A message that Claude Code wrote itself, and not the model, has no tokens.
			if (tokens > 0) yield* Ref.set(contextTokens, tokens);

			const message = id ?? "message";
			const added = messageContent(content);

			if (added.length > 0) {
				const last = yield* contents.find(message);
				const blocks = [...Option.getOrElse(last, () => []), ...added];

				yield* contents.set(message, blocks);
				yield* session.publish({ kind: "session/message", message, role: "assistant", content: blocks });
			}

			for (const block of content) {
				if (block.type === "tool_use") yield* toolCalls.start(block.id, block.name, block.input ?? null);
			}
		}),

		/** Forgets the messages of the turn. */
		close: Effect.andThen(Ref.set(streaming, Option.none()), contents.clear),
	};
});

function tokensOf(usage: RequestUsage | null | undefined): number {
	const { input_tokens, cache_creation_input_tokens, cache_read_input_tokens, output_tokens } = usage ?? {};
	const counts = [input_tokens, cache_creation_input_tokens, cache_read_input_tokens, output_tokens];

	return counts.reduce<number>((sum, count) => sum + (count ?? 0), 0);
}
