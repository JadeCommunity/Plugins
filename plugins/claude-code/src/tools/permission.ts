import type { ToolInput } from "../messages.ts";
import type { PermissionContent, PermissionRequest } from "@jade/plugin-sdk/contract";

import { textsOf, whenFits } from "@jade/plugin-sdk/contract";
import { Option, Predicate, Record, Schema } from "effect";

import { permissionTitle } from "./description.ts";
import { changeOf } from "./diffs.ts";

/** What a request says of the input of a tool, and the members of the input that this covers. */
type Shown = {
	readonly detail?: string;
	readonly content?: PermissionContent;
	readonly members: ReadonlyArray<string>;
};

const readNotebookEdit = Schema.decodeUnknownOption(
	Schema.Struct({ notebook_path: Schema.String, new_source: Schema.String, edit_mode: whenFits(Schema.String) }),
);

/**
 * What a request for the permission to use a tool shows.
 *
 * Every member of the input is in the title, the detail, a change or a plan, and what is left is in the arguments. So the
 * person also sees what a later version of Claude Code adds to a tool.
 */
export function permissionOf(name: string, input: ToolInput): Pick<PermissionRequest, "title" | "detail" | "content"> {
	const { title, subject } = permissionTitle(name, input);
	const { detail, content: shown, members } = shownOf(name, input);
	const text = argumentsText(input, [subject, ...members]);

	const content: PermissionContent[] = [];

	if (shown !== undefined) content.push(shown);

	if (text !== undefined) content.push({ type: "arguments", text });

	return { title, detail, content: content.length === 0 ? undefined : content };
}

function shownOf(name: string, input: ToolInput): Shown {
	switch (name) {
		case "Bash":
			return ofCommand(input);
		case "Edit":
		case "Write":
			return ofChange(name, input);
		case "NotebookEdit":
			return ofCell(input);
		case "ExitPlanMode":
			return ofPlan(input);
		default:
			return { members: [] };
	}
}

/** The words of the model about a command. A flag that is off changes nothing, so the person need not read it. */
function ofCommand(input: ToolInput): Shown {
	const { description } = textsOf(input);
	const flags = ["run_in_background", "dangerouslyDisableSandbox"];
	const flagsOff = flags.filter((flag) => Predicate.hasProperty(input, flag) && input[flag] === false);

	return {
		detail: description || undefined,
		members: description === undefined ? flagsOff : ["description", ...flagsOff],
	};
}

function ofChange(name: string, input: ToolInput): Shown {
	return Option.match(changeOf(name, input), {
		onNone: () => ({ members: [] }),
		onSome: (change) => ({
			content: { type: "change", ...change },
			members: name === "Write" ? ["content"] : ["old_string", "new_string", "replace_all"],
		}),
	});
}

/**
 * The new source of a cell. Claude Code does not say what a cell held before, so only a new one has an old text, which is
 * empty. The arguments say which cell it is. They are all that there is to show when the call deletes it.
 */
function ofCell(input: ToolInput): Shown {
	return readNotebookEdit(input).pipe(
		Option.filter(({ edit_mode: mode }) => mode !== "delete"),
		Option.match({
			onNone: () => ({ members: [] }),
			onSome: ({ notebook_path: path, new_source: newText, edit_mode: mode }) => {
				const oldText = mode === "insert" ? "" : undefined;

				return { content: { type: "change", path, oldText, newText, scope: "onePlace" }, members: ["new_source"] };
			},
		}),
	);
}

/** The plan that Claude Code wrote, which it adds to the input with the path of its own file for it. */
function ofPlan(input: ToolInput): Shown {
	const { plan } = textsOf(input);

	return plan ? { content: { type: "plan", text: plan }, members: ["plan", "planFilePath"] } : { members: [] };
}

/** The input without `members`, as JSON with a line for each argument, or nothing when no argument is left. */
function argumentsText(input: ToolInput, members: ReadonlyArray<string | undefined>): string | undefined {
	if (!Predicate.isObject(input)) return input === null ? undefined : JSON.stringify(input, null, 2);

	const rest = Record.filter(input, (_, member) => !members.includes(member));

	return Record.isEmptyRecord(rest) ? undefined : JSON.stringify(rest, null, 2);
}
