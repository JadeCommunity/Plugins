import type { ToolArguments } from "../messages.ts";
import type { DiffUpdate } from "@jade/plugin-sdk/contract";

import { itemsThatFit, whenFits } from "@jade/plugin-sdk/contract";
import { Option, Schema } from "effect";

const Block = Schema.Struct({ oldText: Schema.String, newText: Schema.String });

const readBlock = Schema.decodeUnknownOption(Block);
const readEdit = Schema.decodeUnknownOption(
	Schema.Struct({ path: Schema.String, edits: whenFits(itemsThatFit(Block)) }),
);
const readWrite = Schema.decodeUnknownOption(Schema.Struct({ path: Schema.String, content: Schema.String }));

/**
 * The diffs of a tool call that changed a file.
 *
 * The `edit` of Pi replaces blocks of text, so each block is a diff. Its `write` replaces a file whole, and Pi does not
 * say what the file held.
 */
export function diffsOf(toolCall: string, name: string, parameters: ToolArguments): DiffUpdate[] {
	if (name === "write")
		return Option.toArray(readWrite(parameters)).map(({ path, content: newText }) => {
			return { diff: `${toolCall}:0`, toolCall, path, newText };
		});

	const edit = name === "edit" ? Option.getOrUndefined(readEdit(parameters)) : undefined;

	if (edit === undefined) return [];

	// Older versions took one block in the arguments.
	const { path, edits = Option.toArray(readBlock(parameters)) } = edit;

	return edits.map((block, index) => ({ diff: `${toolCall}:${index}`, toolCall, path, ...block }));
}
