import type { ConversationMessage, ToolResult } from "./messages.ts";
import type { ContentBlock } from "@jade/plugin-sdk/contract";

import { Predicate } from "effect";

/** The text and the thinking of a message. A block without text, such as thinking that a provider hides, is left out. */
export function messageContent(content: ConversationMessage["content"] = []): ContentBlock[] {
	if (Predicate.isString(content)) return messageContent([{ type: "text", text: content }]);

	return content.flatMap((block): ContentBlock[] => {
		if (block.type === "text" && block.text !== "") return [{ type: "text", text: block.text }];

		if (block.type === "thinking" && block.thinking !== "") return [{ type: "thinking", text: block.thinking }];

		return [];
	});
}

/** The text that a tool wrote. */
export function toolOutput({ content = [] }: ToolResult): ContentBlock[] {
	return content.flatMap((block) => (block.type === "text" ? [{ type: "text", text: block.text }] : []));
}
