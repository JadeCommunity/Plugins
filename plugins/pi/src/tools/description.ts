import type { ToolArguments, ToolResult } from "../messages.ts";
import type { ToolCallCategory, ToolCallCommand } from "@jade/plugin-sdk/contract";

import { textsOf } from "@jade/plugin-sdk/contract";
import { Option, Schema } from "effect";

/** What a tool of Pi does, the verb of its title, and the argument that the verb is about, when one says it. */
type Tool = { category: ToolCallCategory; verb: string; subject?: string };

const tools: Partial<Record<string, Tool>> = {
	bash: { category: "execute", verb: "Run", subject: "command" },
	codemode: { category: "runTools", verb: "Run a script" },
	edit: { category: "edit", verb: "Edit", subject: "path" },
	find: { category: "search", verb: "Find", subject: "pattern" },
	grep: { category: "search", verb: "Search for", subject: "pattern" },
	ls: { category: "search", verb: "List", subject: "path" },
	read: { category: "read", verb: "Read", subject: "path" },
	write: { category: "edit", verb: "Write", subject: "path" },

	// The tools of the host (D-0160).
	mcp__jade__start: { category: "other", verb: "Start a session:", subject: "title" },
	mcp__jade__message: { category: "other", verb: "Send a message to a session" },
	mcp__jade__list: { category: "other", verb: "List the started sessions" },
	mcp__jade__read: { category: "read", verb: "Read the messages of a session" },
	mcp__jade__stop: { category: "other", verb: "Stop the turn of a session" },
};

export function categoryOf(name: string): ToolCallCategory {
	return tools[name]?.category ?? "other";
}

/** A short description of a tool call for the person. A tool that is not known here keeps its name. */
export function titleOf(name: string, parameters: ToolArguments): string {
	const tool = tools[name];

	if (tool === undefined) return name;

	if (tool.subject === undefined) return tool.verb;

	const subject = subjectOf(name, textsOf(parameters)[tool.subject]);

	return subject === undefined ? name : `${tool.verb} ${subject}`;
}

function subjectOf(name: string, subject: string | undefined): string | undefined {
	switch (name) {
		case "bash":
			// A command can have several lines, and the first one has to do. The call has all of them in its command.
			return subject?.split("\n")[0];
		case "ls":
			return subject ?? ".";
		default:
			return subject;
	}
}

/** The command that a tool call runs, whole. Pi says nothing about it. */
export function commandOf(name: string, parameters: ToolArguments): ToolCallCommand | undefined {
	const { command } = textsOf(parameters);

	return name === "bash" && command !== undefined ? { text: command } : undefined;
}

/** The result of the tool `start` of the host, as Pi has it. */
const StartResult = Schema.Struct({ structuredContent: Schema.Struct({ session: Schema.String }) });

/** The session that a tool call started, which only the tool of the host does (D-0160). */
export function startedSessionOf(name: string, result: ToolResult): string | undefined {
	if (name !== "mcp__jade__start") return undefined;

	return Option.getOrUndefined(Schema.decodeUnknownOption(StartResult)(result.structuredContent))?.structuredContent
		.session;
}

/** The files that a tool call reads or changes, as far as its arguments say. */
export function locationsOf(parameters: ToolArguments): string[] {
	const { path } = textsOf(parameters);

	return path === undefined ? [] : [path];
}
