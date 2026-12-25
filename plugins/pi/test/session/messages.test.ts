import { expect, test } from "bun:test";

import { assistantStart, openSession, piece } from "../support.ts";

test("a line that is no message gives no action", async () => {
	const { receive } = await openSession();

	for (const line of ["Warning: something on the wrong stream", "", "[1, 2]", '{"no":"type"}'])
		expect(await receive(line)).toEqual([]);
});

test("a message of an unknown kind gives no action, and the session goes on", async () => {
	const { receive, log } = await openSession();

	expect(await receive({ type: "a_kind_from_the_future", value: 1 })).toEqual([]);

	await receive(assistantStart(7));

	expect(await receive(piece("text_delta", "Hello"))).toMatchObject([
		{ emit: { kind: "session/messageChunk", message: "assistant-7", content: { type: "text", text: "Hello" } } },
	]);

	expect(log).toEqual([]);
});

test("thinking streams as thinking blocks of the same message", async () => {
	const { receive } = await openSession();

	await receive(assistantStart(9));

	expect(await receive(piece("thinking_delta", "Let me see"))).toMatchObject([
		{ emit: { message: "assistant-9", content: { type: "thinking", text: "Let me see" } } },
	]);
});

test("the first piece of a thought says when it started, because its text can come at once at the end", async () => {
	const { receive, setTime } = await openSession();

	const thought = async (...pieces: string[]) => {
		const contents = [];

		for (const text of pieces) contents.push(...(await receive(piece("thinking_delta", text))));

		return contents;
	};

	await receive(assistantStart(9));

	setTime(1000);
	await receive({ type: "message_update", assistantMessageEvent: { type: "thinking_start", contentIndex: 0 } });
	setTime(7000);

	expect(await thought("Let me ", "see")).toEqual([
		{ emit: expect.objectContaining({ content: { type: "thinking", text: "Let me ", startedAt: 1000 } }) },
		{ emit: expect.objectContaining({ content: { type: "thinking", text: "see" } }) },
	]);

	await receive(assistantStart(10));

	expect(await thought("Again")).toEqual([
		{ emit: expect.objectContaining({ content: { type: "thinking", text: "Again" } }) },
	]);
});

test("a member that Pi sets to null is one that it leaves out", async () => {
	const { receive, log } = await openSession();

	const message = {
		role: "assistant",
		content: [{ type: "text", text: "Done" }],
		stopReason: "stop",
		errorMessage: null,
		timestamp: 3,
		usage: null,
	};

	expect(await receive({ type: "message_end", message })).toMatchObject([
		{ emit: { kind: "session/message", message: "assistant-3", content: [{ type: "text", text: "Done" }] } },
	]);

	expect(log).toEqual([]);
});

test("the name of the session becomes its title", async () => {
	const { receive } = await openSession();

	expect(await receive({ type: "session_info_changed", name: "Fix the build" })).toEqual([
		{ emit: { kind: "session/details", session: "session-1", title: "Fix the build" } },
	]);
});
