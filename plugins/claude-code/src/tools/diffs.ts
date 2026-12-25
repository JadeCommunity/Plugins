import type { ToolInput } from "../messages.ts";
import type { DiffUpdate } from "@jade/plugin-sdk/contract";

import { Option, Schema } from "effect";

const readWrite = Schema.decodeUnknownOption(Schema.Struct({ file_path: Schema.String, content: Schema.String }));

const readEdit = Schema.decodeUnknownOption(
	Schema.Struct({ file_path: Schema.String, old_string: Schema.String, new_string: Schema.String }),
);

/**
 * The change that a finished tool call made to a file.
 *
 * `Edit` replaces a piece of text. `Write` replaces a file whole, and Claude Code does not say what the file held.
 */
export function diffOf(toolCall: string, name: string, input: ToolInput): Option.Option<DiffUpdate> {
	const diff = { diff: toolCall, toolCall };

	if (name === "Write")
		return Option.map(readWrite(input), ({ file_path: path, content: newText }) => ({ ...diff, path, newText }));

	if (name !== "Edit") return Option.none();

	return Option.map(readEdit(input), ({ file_path: path, old_string: oldText, new_string: newText }) => {
		return { ...diff, path, oldText, newText };
	});
}
