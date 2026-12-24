import type { ToolArguments } from "../messages.ts";
import type { DiffUpdate } from "@jade/plugin-sdk/contract";

import { memberOf, textIn } from "./arguments.ts";

type Change = Pick<DiffUpdate, "oldText" | "newText">;

/**
 * The diffs of a tool call that changed a file.
 *
 * The `edit` of Pi replaces blocks of text, so each block is a diff. Its `write` replaces a file whole, and Pi does not
 * say what the file held.
 */
export function diffsOf(toolCall: string, name: string, parameters: ToolArguments): DiffUpdate[] {
	const path = textIn(parameters, "path");

	if (path === undefined) return [];

	return changesOf(name, parameters).map((change, index) => ({
		diff: `${toolCall}:${index}`,
		toolCall,
		path,
		...change,
	}));
}

function changesOf(name: string, parameters: ToolArguments): Change[] {
	if (name === "edit") return blocksIn(parameters).flatMap(replacement);

	const newText = name === "write" ? textIn(parameters, "content") : undefined;

	return newText === undefined ? [] : [{ newText }];
}

/** The blocks of an `edit`: the list in `edits`, or the one block that older versions took in the arguments. */
function blocksIn(parameters: ToolArguments): ReadonlyArray<ToolArguments> {
	const edits = memberOf(parameters, "edits");

	return Array.isArray(edits) ? edits : [parameters];
}

function replacement(block: ToolArguments): Change[] {
	const oldText = textIn(block, "oldText");
	const newText = textIn(block, "newText");

	return oldText === undefined || newText === undefined ? [] : [{ oldText, newText }];
}
