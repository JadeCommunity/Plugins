import type { MessageOf, ToolResult } from "./messages.ts";
import type { ContentBlock } from "@jade/plugin-sdk/contract";

import { Predicate } from "effect";

type MessageContent = NonNullable<MessageOf<"assistant">["message"]["content"]>;

type Delta = Extract<MessageOf<"stream_event">["event"], { readonly type: "content_block_delta" }>["delta"];

/** The text and the thinking of a message. Thinking without text, which the model hides, is left out. */
export function messageContent(content: MessageContent): ContentBlock[] {
	return content.flatMap((block): ContentBlock[] => {
		if (block.type === "text") return [{ type: "text", text: block.text }];

		if (block.type === "thinking" && block.thinking) return [{ type: "thinking", text: block.thinking }];

		return [];
	});
}

/** The text or the thinking of a piece of a message, when it has any. */
export function pieceContent(delta: Delta): ContentBlock | undefined {
	if (delta.type === "text_delta" && delta.text !== "") return { type: "text", text: delta.text };

	if (delta.type === "thinking_delta" && delta.thinking) return { type: "thinking", text: delta.thinking };

	return undefined;
}

/** The text that a tool gave. */
export function resultText({ content = "" }: ToolResult): string {
	return Predicate.isString(content) ? content : content.map(({ text }) => text).join("\n");
}
