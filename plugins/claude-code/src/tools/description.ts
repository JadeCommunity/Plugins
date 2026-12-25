import type { ToolInput } from "../messages.ts";
import type { ToolCallCategory, ToolCallCommand } from "@jade/plugin-sdk/contract";

import { textsOf } from "@jade/plugin-sdk/contract";

import { questionTool } from "./questions.ts";

/**
 * The tools whose calls the person does not see. A question shows as a question, and `ToolSearch` only loads the schemas
 * of other tools.
 */
const hiddenTools = new Set([questionTool, "ToolSearch"]);

export function isHidden(name: string): boolean {
	return hiddenTools.has(name);
}

/** The tools that run a command. `Monitor` can also listen to a WebSocket, and then it has none. */
const commandTools = new Set(["Bash", "Monitor", "PowerShell"]);

type Texts = ReturnType<typeof textsOf>;

/** How the calls of a tool show. */
type Appearance = {
	readonly category: ToolCallCategory;

	/** The title of a call, or nothing when its input does not have what the title needs. */
	readonly title: (input: Texts) => string | undefined;

	/** The member of the input that the title has whole. */
	readonly subject?: string;

	/** The member of the input with the file or the folder of the call. */
	readonly location?: string;
};

const appearances = new Map<string, Appearance>([
	["Bash", { category: "execute", title: ({ description, command }) => description ?? command }],
	["Read", { category: "read", ...titled("Read", "file_path"), location: "file_path" }],
	["Write", { category: "edit", ...titled("Write", "file_path"), location: "file_path" }],
	["Edit", { category: "edit", ...titled("Edit", "file_path"), location: "file_path" }],
	["NotebookEdit", { category: "edit", ...titled("Edit", "notebook_path"), location: "notebook_path" }],
	["Glob", { category: "search", ...titled("Search", "pattern"), location: "path" }],
	["Grep", { category: "search", ...titled("Search", "pattern"), location: "path" }],
	["WebSearch", { category: "search", ...titled("Search", "query") }],
	["WebFetch", { category: "fetch", ...titled("Fetch", "url") }],
	["TaskCreate", { category: "think", ...titled("Add task", "subject") }],
	["TaskUpdate", { category: "think", title: taskUpdateTitle }],
	["ExitPlanMode", { category: "other", title: () => "Leave plan mode" }],
]);

const otherTool: Appearance = { category: "other", title: ({ description }) => description };

/** What a tool call is, for the person. A call without a title has the name of its tool. */
export function describe(name: string, input: ToolInput) {
	const { category, title, location } = appearances.get(name) ?? otherTool;
	const texts = textsOf(input);
	const path = location === undefined ? undefined : texts[location];

	return {
		title: title(texts) ?? name,
		command: commandOf(name, texts),
		category,
		locations: path === undefined ? [] : [path],
	};
}

/** The command that a tool call runs, whole, with the words of the model about it. */
function commandOf(name: string, { command, description }: Texts): ToolCallCommand | undefined {
	if (!commandTools.has(name) || command === undefined) return undefined;

	return { text: command, description: description || undefined };
}

/**
 * What a request for the permission to use a tool asks, with the member of the input that it says whole.
 *
 * It never takes the title from what a call says about itself, which the title of a tool call can do. That would hide which
 * command or which tool the person allows.
 */
export function permissionTitle(name: string, input: ToolInput): { readonly title: string; readonly subject?: string } {
	const texts = textsOf(input);

	if (name === "Bash" && texts.command !== undefined) return { title: `Run ${texts.command}`, subject: "command" };

	const appearance = appearances.get(name);
	const title = appearance?.title(texts);

	return title === undefined ? { title: name } : { title, subject: appearance?.subject };
}

/** A title with a verb and the member of the input that the call is about. */
function titled(verb: string, subject: string): Pick<Appearance, "title" | "subject"> {
	return {
		title: ({ [subject]: text }) => (text === undefined ? undefined : `${verb} ${text}`),
		subject,
	};
}

function taskUpdateTitle({ taskId, status }: Texts): string | undefined {
	if (taskId === undefined) return undefined;

	return status === undefined ? `Update task #${taskId}` : `Mark task #${taskId} as ${status.replaceAll("_", " ")}`;
}
