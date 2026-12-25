import type { ToolInput } from "../messages.ts";
import type { ToolCallCategory } from "@jade/plugin-sdk/contract";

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

type Texts = ReturnType<typeof textsOf>;

/** How the calls of a tool show. */
type Appearance = {
	readonly category: ToolCallCategory;

	/** The title of a call, or nothing when its input does not have what the title needs. */
	readonly title: (input: Texts) => string | undefined;

	/** The member of the input with the file or the folder of the call. */
	readonly location?: string;
};

const appearances = new Map<string, Appearance>([
	["Bash", { category: "execute", title: ({ description, command }) => description ?? command }],
	["Read", { category: "read", title: titled("Read", "file_path"), location: "file_path" }],
	["Write", { category: "edit", title: titled("Write", "file_path"), location: "file_path" }],
	["Edit", { category: "edit", title: titled("Edit", "file_path"), location: "file_path" }],
	["NotebookEdit", { category: "edit", title: titled("Edit", "notebook_path"), location: "notebook_path" }],
	["Glob", { category: "search", title: titled("Search", "pattern"), location: "path" }],
	["Grep", { category: "search", title: titled("Search", "pattern"), location: "path" }],
	["WebSearch", { category: "search", title: titled("Search", "query") }],
	["WebFetch", { category: "fetch", title: titled("Fetch", "url") }],
	["TaskCreate", { category: "think", title: titled("Add task", "subject") }],
	["TaskUpdate", { category: "think", title: taskUpdateTitle }],
]);

const otherTool: Appearance = { category: "other", title: ({ description }) => description };

/** What a tool call is, for the person. A call without a title has the name of its tool. */
export function describe(name: string, input: ToolInput) {
	const { category, title, location } = appearances.get(name) ?? otherTool;
	const texts = textsOf(input);
	const path = location === undefined ? undefined : texts[location];

	return { title: title(texts) ?? name, category, locations: path === undefined ? [] : [path] };
}

/** What a request for the permission to use a tool asks. It shows the whole command, which its description would hide. */
export function permissionTitle(name: string, input: ToolInput): string {
	const command = name === "Bash" ? textsOf(input).command : undefined;

	return command === undefined ? describe(name, input).title : `Run ${command}`;
}

/** A title with a verb and the member of the input that the call is about. */
function titled(verb: string, member: string): Appearance["title"] {
	return ({ [member]: subject }) => (subject === undefined ? undefined : `${verb} ${subject}`);
}

function taskUpdateTitle({ taskId, status }: Texts): string | undefined {
	if (taskId === undefined) return undefined;

	return status === undefined ? `Update task #${taskId}` : `Mark task #${taskId} as ${status.replaceAll("_", " ")}`;
}
