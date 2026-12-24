import type { Block, ToolArguments, ToolResult } from "./messages.ts";
import type { ContentBlock, ToolCallCategory } from "@jade/plugin-sdk/contract";
import type { Schema } from "effect";

import { Predicate } from "effect";

const categories: Partial<Record<string, ToolCallCategory>> = {
	bash: "execute",
	edit: "edit",
	find: "search",
	grep: "search",
	ls: "search",
	read: "read",
	write: "edit",
};

/** How a tool shows: the verb, and the argument that the verb is about. */
const titles: Partial<Record<string, { verb: string; subject: string }>> = {
	bash: { verb: "Run", subject: "command" },
	edit: { verb: "Edit", subject: "path" },
	find: { verb: "Find", subject: "pattern" },
	grep: { verb: "Search for", subject: "pattern" },
	ls: { verb: "List", subject: "path" },
	read: { verb: "Read", subject: "path" },
	write: { verb: "Write", subject: "path" },
};

export function categoryOf(tool: string): ToolCallCategory {
	return categories[tool] ?? "other";
}

/** A short description of a tool call for the person. A tool that is not known here keeps its name. */
export function titleOf(tool: string, toolArguments: ToolArguments): string {
	const title = titles[tool];

	if (title === undefined) return tool;

	const subject = textOf(toolArguments[title.subject])?.split("\n")[0] ?? (tool === "ls" ? "." : undefined);

	return subject === undefined ? tool : `${title.verb} ${subject}`;
}

/** The files that a tool call reads or changes, as far as its arguments say. */
export function locationsOf(toolArguments: ToolArguments): string[] {
	const path = textOf(toolArguments.path);

	return path === undefined ? [] : [path];
}

function textOf(value: Schema.Json | undefined): string | undefined {
	return Predicate.isString(value) ? value : undefined;
}

/** The text that a tool wrote. */
export function outputOf({ content = [] }: ToolResult): ContentBlock[] {
	return content.flatMap((block) => (block.type === "text" ? [{ type: "text", text: block.text }] : []));
}

/** The text and the thinking of a message, without the blocks that have nothing to show. */
export function contentOf(content: string | ReadonlyArray<Block> = []): ContentBlock[] {
	if (Predicate.isString(content)) return contentOf([{ type: "text", text: content }]);

	return content.flatMap((block): ContentBlock[] => {
		if (block.type === "text" && block.text !== "") return [{ type: "text", text: block.text }];

		if (block.type === "thinking" && block.thinking !== "") return [{ type: "thinking", text: block.thinking }];

		return [];
	});
}
