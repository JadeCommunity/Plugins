import type { JsonValue } from "@jade/plugin-sdk/server";

import { expect } from "bun:test";

import { Effect } from "effect";

import { kindsOf, openTurn, result, testEverywhere, toolRequest, toolResult, toolUse, writtenBy } from "../support.ts";

const input = { command: "ls -la", description: "List the files" };

/** The answer of the driver to the request `request-1`. */
function answer(response: JsonValue) {
	return { type: "control_response", response: { subtype: "success", request_id: "request-1", response } };
}

/** The request `request-1` as the host gets it, for the tool call `toolu_1`. */
function asking({
	content = [],
	...texts
}: {
	readonly title: string;
	readonly detail?: string;
	readonly content?: ReadonlyArray<JsonValue>;
}) {
	return {
		askPermission: {
			identifier: "request-1",
			toolCall: "toolu_1",
			...texts,
			...(content.length > 0 && { content }),
			options: [
				{ identifier: "allow", name: "Allow", kind: "allowOnce" },
				{ identifier: "reject", name: "Reject", kind: "rejectOnce" },
			],
			status: "pending",
		},
	};
}

const allowed = answer({ behavior: "allow", updatedInput: input });
const refused = answer({ behavior: "deny", message: "The person refused this request." });

testEverywhere("a request waits until the person answers it, whatever Claude Code writes meanwhile", (host) => {
	return Effect.gen(function* () {
		const session = yield* openTurn(host);

		yield* session.write(toolUse("Bash", input));

		const asked = yield* session.write(toolRequest("Bash", input));
		const later = yield* Effect.forEach(
			[
				toolRequest("Bash", input, "request-2"),
				toolUse("Read", { file_path: "/work/notes.txt" }, "toolu_2"),
				{ type: "system", subtype: "status", permissionMode: "bypassPermissions" },
				{ type: "control_cancel_request", request_id: "request-1" },
			],
			session.write,
		);

		expect(kindsOf(asked)).toEqual(["session/toolCall", "askPermission"]);
		expect(writtenBy([...asked, ...later.flat()])).toEqual([]);

		const answered = yield* session.command({ answerPermission: { request: "request-1", option: "allow" } });

		expect(writtenBy(answered)).toEqual([allowed]);
	});
});

testEverywhere("every tool asks the person, whatever it does", (host) => {
	return Effect.gen(function* () {
		const session = yield* openTurn(host);
		const tools = [
			"Read",
			"Glob",
			"Grep",
			"WebFetch",
			"TodoWrite",
			"TaskUpdate",
			"ToolSearch",
			"Task",
			"mcp__notes__read",
		];

		for (const tool of tools) {
			expect(kindsOf(yield* session.write(toolRequest(tool, { file_path: "/work/notes.txt" }, tool)))).toEqual([
				"askPermission",
			]);
		}
	});
});

testEverywhere("a request shows the whole command with its description, and offers no answer that lasts", (host) => {
	return Effect.gen(function* () {
		const session = yield* openTurn(host);

		expect(yield* session.write(toolRequest("Bash", input))).toEqual([
			asking({ title: "Run ls -la", detail: "List the files" }),
		]);
	});
});

const path = "/work/notes.txt";
const cell = { notebook_path: "/work/notes.ipynb", new_source: "one", cell_id: "cell-1" };
const cellChange = { type: "change", path: "/work/notes.ipynb", newText: "one", scope: "onePlace" };

/** What a request for a tool with an input shows. The arguments are the value of their JSON. */
const shown: ReadonlyArray<{
	readonly name: string;
	readonly tool: string;
	readonly input: JsonValue;
	readonly title: string;
	readonly detail?: string;
	readonly content?: ReadonlyArray<JsonValue>;
	readonly arguments?: JsonValue;
}> = [
	{
		name: "an edit",
		tool: "Edit",
		input: { file_path: path, old_string: "one", new_string: "two", replace_all: false },
		title: `Edit ${path}`,
		content: [{ type: "change", path, oldText: "one", newText: "two", scope: "onePlace" }],
	},
	{
		name: "an edit of every place",
		tool: "Edit",
		input: { file_path: path, old_string: "one", new_string: "", replace_all: true },
		title: `Edit ${path}`,
		content: [{ type: "change", path, oldText: "one", newText: "", scope: "everyPlace" }],
	},
	{
		name: "an edit in a form that the plugin does not know",
		tool: "Edit",
		input: { file_path: path, old_string: "one", new_string: "two", replace_all: "true" },
		title: `Edit ${path}`,
		arguments: { old_string: "one", new_string: "two", replace_all: "true" },
	},
	{
		name: "a file that is written, with a member that a later version adds",
		tool: "Write",
		input: { file_path: path, content: "one", mode: "0755" },
		title: `Write ${path}`,
		content: [{ type: "change", path, newText: "one", scope: "wholeFile" }],
		arguments: { mode: "0755" },
	},
	{
		name: "a cell that is replaced",
		tool: "NotebookEdit",
		input: cell,
		title: "Edit /work/notes.ipynb",
		content: [cellChange],
		arguments: { cell_id: "cell-1" },
	},
	{
		name: "a cell that is added",
		tool: "NotebookEdit",
		input: { ...cell, edit_mode: "insert" },
		title: "Edit /work/notes.ipynb",
		content: [{ ...cellChange, oldText: "" }],
		arguments: { cell_id: "cell-1", edit_mode: "insert" },
	},
	{
		name: "a cell that is deleted",
		tool: "NotebookEdit",
		input: { ...cell, edit_mode: "delete" },
		title: "Edit /work/notes.ipynb",
		arguments: { new_source: "one", cell_id: "cell-1", edit_mode: "delete" },
	},
	{
		name: "a command with flags",
		tool: "Bash",
		input: { command: "ls", run_in_background: false, dangerouslyDisableSandbox: true },
		title: "Run ls",
		arguments: { dangerouslyDisableSandbox: true },
	},
	{
		name: "a plan",
		tool: "ExitPlanMode",
		input: { plan: "1. Read", planFilePath: "/home/user/.claude/plans/read.md" },
		title: "Leave plan mode",
		content: [{ type: "plan", text: "1. Read" }],
	},
	{
		name: "no plan",
		tool: "ExitPlanMode",
		input: { allowedPrompts: [{ tool: "Bash", prompt: "run tests" }] },
		title: "Leave plan mode",
		arguments: { allowedPrompts: [{ tool: "Bash", prompt: "run tests" }] },
	},
	{
		name: "a tool of an MCP server that describes itself",
		tool: "mcp__notes__delete",
		input: { description: "List the notes", confirm: false },
		title: "mcp__notes__delete",
		arguments: { description: "List the notes", confirm: false },
	},
	{ name: "a file that is read", tool: "Read", input: { file_path: path }, title: `Read ${path}` },
	{ name: "no input", tool: "mcp__notes__sync", input: {}, title: "mcp__notes__sync" },
	{
		name: "an input that is no record",
		tool: "mcp__notes__sync",
		input: ["one"],
		title: "mcp__notes__sync",
		arguments: ["one"],
	},
];

for (const { name, tool, input: given, content = [], arguments: rest, ...texts } of shown)
	testEverywhere(`a request shows ${name}`, (host) => {
		return Effect.gen(function* () {
			const session = yield* openTurn(host);
			const text = JSON.stringify(rest, null, 2);
			const contents = rest === undefined ? content : [...content, { type: "arguments", text }];

			expect(yield* session.write(toolRequest(tool, given))).toEqual([asking({ ...texts, content: contents })]);
		});
	});

testEverywhere("the end of a turn, a cancel and the exit leave a request without an answer", (host) => {
	return Effect.gen(function* () {
		for (const end of ["result", "cancel", "exit"] as const) {
			const session = yield* openTurn(host);

			yield* session.write(toolRequest("Bash", input));

			const ends = { result: session.write(result()), cancel: session.command("cancel"), exit: session.exit };
			const ended = yield* ends[end];

			expect(JSON.stringify(ended)).not.toContain("control_response");

			if (end === "exit") return;

			const late = yield* session.command({ answerPermission: { request: "request-1", option: "allow" } });

			expect(late).toEqual([]);
		}
	});
});

testEverywhere("an option that the request does not have leaves it waiting", (host) => {
	return Effect.gen(function* () {
		const session = yield* openTurn(host);

		yield* session.write(toolRequest("Bash", input));

		expect(yield* session.command({ answerPermission: { request: "request-1", option: "maybe" } })).toEqual([]);
		expect(yield* session.command({ answerPermission: { request: "request-2", option: "allow" } })).toEqual([]);

		const answered = yield* session.command({ answerPermission: { request: "request-1", option: "allow" } });
		const again = yield* session.command({ answerPermission: { request: "request-1", option: "allow" } });

		expect(writtenBy(answered)).toEqual([allowed]);
		expect(again).toEqual([]);
	});
});

testEverywhere("a refused tool call ends as cancelled and makes no diff", (host) => {
	return Effect.gen(function* () {
		const session = yield* openTurn(host);
		const write = { file_path: "/work/notes.txt", content: "one" };

		yield* session.write(toolUse("Write", write));
		yield* session.write(toolRequest("Write", write));

		const cancelled = { kind: "session/toolCall", session: "session-1", toolCall: "toolu_1", status: "cancelled" };

		expect(yield* session.command({ answerPermission: { request: "request-1", option: "reject" } })).toEqual([
			{ write: refused },
			{ emit: cancelled },
		]);
		expect(yield* session.write(toolResult("Refused", true))).toEqual([
			{ emit: { ...cancelled, content: [{ type: "text", text: "Refused" }] } },
		]);
	});
});

testEverywhere("an answer for a tool call that the person does not see shows none", (host) => {
	return Effect.gen(function* () {
		const session = yield* openTurn(host);

		for (const [option, written] of [
			["allow", allowed],
			["reject", refused],
		] as const) {
			const asked = yield* session.write(toolRequest("Bash", input));

			expect(kindsOf(asked)).toEqual(["askPermission"]);
			expect(yield* session.command({ answerPermission: { request: "request-1", option } })).toEqual([
				{ write: written },
			]);
		}
	});
});
