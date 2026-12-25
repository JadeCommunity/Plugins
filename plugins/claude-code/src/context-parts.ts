import type { ContextAnswer } from "./messages.ts";
import type { ContextPart } from "@jade/plugin-sdk/contract";

import { fitParts } from "@jade/plugin-sdk/contract";

/** The kinds of the parts by the identifiers of the rows of `/context`. Any other row keeps its name. */
const kinds = new Map<string, ContextPart["kind"]>([
	["system_prompt", "systemPrompt"],
	["system_tools", "systemTools"],
	["mcp_tools", "mcpTools"],
	["memory_files", "projectInstructions"],
	["skills", "skills"],
	["messages", "messages"],
]);

/** The parts of the context in the answer of Claude Code, which add up to its total. */
export function partsIn({ categories, totalTokens, messageBreakdown }: ContextAnswer): ContextPart[] {
	const parts = categories
		.filter(({ kind }) => kind === "used")
		.flatMap(({ id, name, tokens }): ContextPart[] => {
			const kind = kinds.get(id ?? "");

			if (kind === undefined) return [{ kind: "other", name, tokens, estimated: true }];

			if (kind !== "messages") return [{ kind, tokens, estimated: true }];

			const toolUses = tokens * shareOfTools(messageBreakdown);

			return [
				{ kind, tokens: tokens - toolUses, estimated: true },
				{ kind: "toolUses", tokens: toolUses, estimated: true },
			];
		});

	return fitParts(parts, totalTokens);
}

/** How much of the messages the tool calls and their results are, from 0 to 1. */
function shareOfTools(breakdown: ContextAnswer["messageBreakdown"]): number {
	if (!breakdown) return 0;

	const all = Object.values(breakdown).reduce<number>((sum, tokens) => sum + (tokens ?? 0), 0);

	return all === 0 ? 0 : (breakdown.toolCallTokens + breakdown.toolResultTokens) / all;
}
