import type { ToolInput } from "../messages.ts";
import type { DiffUpdate, ProposedChange } from "@jade/plugin-sdk/contract";

import { maybe } from "@jade/plugin-sdk/contract";
import { Option, Schema } from "effect";

const readWrite = Schema.decodeUnknownOption(Schema.Struct({ file_path: Schema.String, content: Schema.String }));

const readEdit = Schema.decodeUnknownOption(
	Schema.Struct({
		file_path: Schema.String,
		old_string: Schema.String,
		new_string: Schema.String,
		replace_all: maybe(Schema.Boolean),
	}),
);

/**
 * The change that a call of `Edit` or `Write` makes to a file.
 *
 * `Edit` replaces a piece of text. `Write` replaces a file whole, and Claude Code does not say what the file held.
 */
export function changeOf(name: string, input: ToolInput): Option.Option<ProposedChange> {
	if (name === "Write")
		return Option.map(readWrite(input), ({ file_path: path, content: newText }) => {
			return { path, newText, scope: "wholeFile" };
		});

	if (name !== "Edit") return Option.none();

	return Option.map(readEdit(input), ({ file_path: path, old_string: oldText, new_string: newText, replace_all }) => {
		return { path, oldText, newText, scope: replace_all === true ? "everyPlace" : "onePlace" };
	});
}

/** The change that a finished tool call made to a file. */
export function diffOf(toolCall: string, name: string, input: ToolInput): Option.Option<DiffUpdate> {
	return Option.map(changeOf(name, input), ({ path, oldText, newText }) => {
		return { diff: toolCall, toolCall, path, oldText, newText };
	});
}
