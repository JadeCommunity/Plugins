import type { JsonValue } from "@jade/plugin-sdk/server";

import { expect, test } from "bun:test";

import { openSession } from "../support.ts";

/** What the title of a call says, for a tool that Pi runs without having announced it. */
async function titleOf(toolName: string, parameters: JsonValue) {
	const { receive } = await openSession();
	const [description] = await receive({ type: "tool_execution_start", toolCallId: "call", toolName, args: parameters });

	return description;
}

function end(toolName: string, parameters: JsonValue, isError = false) {
	return {
		type: "tool_execution_end",
		toolCallId: "call",
		toolName,
		args: parameters,
		isError,
		result: { content: [] },
	};
}

test("the title of a call says what the tool does, and names the tool when it is not known", async () => {
	expect(await titleOf("ls", {})).toMatchObject({ emit: { title: "List .", category: "search" } });
	expect(await titleOf("grep", { path: "src" })).toMatchObject({ emit: { title: "grep", locations: ["src"] } });
	expect(await titleOf("deploy", null)).toMatchObject({ emit: { title: "deploy", category: "other" } });
});

test("a call that runs a command has the first line in its title and all of them in the command", async () => {
	const command = "cd src\nbun test |\n\ttail -5\n";

	expect(await titleOf("bash", { command, timeout: 60 })).toEqual({
		emit: {
			kind: "session/toolCall",
			session: "session-1",
			toolCall: "call",
			title: "Run cd src",
			command: { text: command },
			category: "execute",
			locations: [],
		},
	});
});

test("a tool that a script calls names the call of the script", async () => {
	const { receive } = await openSession();

	const start = (toolCallId: string, toolName: string, args: JsonValue, parentToolCallId: string | null) => {
		return receive({ type: "tool_execution_start", toolCallId, toolName, args, parentToolCallId });
	};

	const [script] = await start("call", "codemode", { code: "return await tools.read({ path: 'a' })" }, null);
	const [read] = await start("call/1", "read", { path: "a" }, "call");

	expect(script).toEqual({
		emit: {
			kind: "session/toolCall",
			session: "session-1",
			toolCall: "call",
			title: "Run a script",
			category: "runTools",
			locations: [],
		},
	});

	expect(read).toMatchObject({ emit: { toolCall: "call/1", parent: "call", title: "Read a", category: "read" } });
});

test("each block of an edit becomes a diff, and a block without both texts does not", async () => {
	const { receive } = await openSession();

	const edits = [{ oldText: "a", newText: "b" }, { oldText: "c" }, { oldText: "d", newText: "" }];
	const [, ...diffs] = await receive(end("edit", { path: "note.txt", edits }));

	expect(diffs).toMatchObject([
		{ emit: { kind: "session/diff", diff: "call:0", path: "note.txt", oldText: "a", newText: "b" } },
		{ emit: { kind: "session/diff", diff: "call:1", path: "note.txt", oldText: "d", newText: "" } },
	]);
});

test("an edit of an older version has its block in the arguments", async () => {
	const { receive } = await openSession();

	expect(await receive(end("edit", { path: "note.txt", oldText: "a", newText: "b" }))).toHaveLength(2);
});

test("a tool that failed has no diff", async () => {
	const { receive } = await openSession();

	expect(await receive(end("write", { path: "note.txt", content: "text" }, true))).toMatchObject([
		{ emit: { kind: "session/toolCall", status: "failed" } },
	]);
});
