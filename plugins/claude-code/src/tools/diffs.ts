import type { ToolInput } from "../messages.ts";
import type { DiffUpdate } from "@jade/plugin-sdk/contract";

import { textIn } from "./input.ts";

/**
 * The change that a finished tool call made to a file.
 *
 * `Edit` replaces a piece of text. `Write` replaces a file whole, and Claude Code does not say what the file held.
 */
export function diffOf(toolCall: string, name: string, input: ToolInput): DiffUpdate | undefined {
	const path = textIn(input, "file_path");
	const change = changeOf(name, input);

	return path === undefined || change === undefined ? undefined : { diff: toolCall, toolCall, path, ...change };
}

function changeOf(name: string, input: ToolInput): Pick<DiffUpdate, "oldText" | "newText"> | undefined {
	if (name === "Write") {
		const newText = textIn(input, "content");

		return newText === undefined ? undefined : { newText };
	}

	if (name !== "Edit") return undefined;

	const oldText = textIn(input, "old_string");
	const newText = textIn(input, "new_string");

	return oldText === undefined || newText === undefined ? undefined : { oldText, newText };
}
