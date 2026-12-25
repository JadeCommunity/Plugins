import type { JsonValue } from "@jade/plugin-sdk/server";

import { expect } from "bun:test";

import { Effect } from "effect";

import {
	kindsOf,
	openSession,
	openTurn,
	reply,
	result,
	testEverywhere,
	toolRequest,
	toolResult,
	toolUse,
	updatesOf,
} from "../support.ts";

const text = (content: string) => ({ type: "text", text: content });
const cancelled = (toolCall: string) => {
	return { emit: { kind: "session/toolCall", session: "session-1", toolCall, status: "cancelled" } };
};

testEverywhere("a prompt reaches Claude Code with its texts and its images in the order of the person", (host) => {
	return Effect.gen(function* () {
		const session = yield* openSession(host);
		const image = { type: "image", mediaType: "image/png", data: "AAAA" } as const;
		const source = { type: "base64", media_type: "image/png", data: "AAAA" };
		const messageWith = (...content: JsonValue[]) => {
			return [{ write: { type: "user", message: { role: "user", content } } }];
		};

		const prompt = [{ type: "text", text: "Before" }, image, { type: "text", text: "After" }] as const;

		expect(yield* session.command({ prompt })).toEqual(
			messageWith(text("Before"), { type: "image", source }, text("After")),
		);

		yield* session.write(result());

		expect(yield* session.command({ prompt: [image] })).toEqual(messageWith({ type: "image", source }));
	});
});

testEverywhere("the result of a turn says why it ended", (host) => {
	return Effect.gen(function* () {
		const cases = [
			{ members: { terminal_reason: "completed", stop_reason: "end_turn" }, reason: "turnEnded" },
			{ members: { stop_reason: "max_tokens" }, reason: "limitReached" },
			{ members: { stop_reason: "model_context_window_exceeded" }, reason: "limitReached" },
			{ members: { is_error: true, terminal_reason: "prompt_too_long" }, reason: "limitReached" },
			{ members: { is_error: true, subtype: "error_max_turns" }, reason: "limitReached" },
			{ members: { is_error: true, subtype: "error_max_budget_usd" }, reason: "limitReached" },
			{ members: { stop_reason: "refusal" }, reason: "refused" },
			{ members: { is_error: true, terminal_reason: "aborted_tools" }, reason: "cancelled" },
			{ members: { is_error: true, subtype: "error_during_execution" }, reason: null },
		];

		for (const { members, reason } of cases) {
			const session = yield* openTurn(host);

			expect(yield* session.write(result(members))).toEqual([{ endTurn: reason }]);
		}
	});
});

testEverywhere("what no turn asked for ends nothing", (host) => {
	return Effect.gen(function* () {
		const session = yield* openSession(host);

		expect(yield* session.write(result())).toEqual([]);
		expect(yield* session.command("cancel")).toEqual([]);
		expect(yield* session.exit).toEqual([]);
	});
});

testEverywhere("a cancel ends the turn at once, and what Claude Code still writes of it is left out", (host) => {
	return Effect.gen(function* () {
		const session = yield* openTurn(host);

		yield* session.write(toolUse("Bash", { command: "sleep 30" }));

		const interrupt = { type: "control_request", request_id: "jade-2", request: { subtype: "interrupt" } };

		expect(yield* session.command("cancel")).toEqual([
			{ write: interrupt },
			cancelled("toolu_1"),
			{ endTurn: "cancelled" },
		]);

		yield* session.prompt;

		expect(yield* session.write(reply(text("From the cancelled turn")))).toEqual([]);
		expect(yield* session.write(toolRequest("Bash", { command: "ls" }))).toEqual([]);
		expect(yield* session.write(result({ is_error: true, terminal_reason: "aborted_streaming" }))).toEqual([]);
		expect(kindsOf(yield* session.write(reply(text("From the new turn"))))).toEqual(["session/message"]);
		expect(yield* session.write(result())).toEqual([{ endTurn: "turnEnded" }]);
	});
});

testEverywhere("an exit ends the turn and the tool calls that it left open", (host) => {
	return Effect.gen(function* () {
		const session = yield* openTurn(host);

		yield* session.write(toolUse("Bash", { command: "sleep 30" }, "toolu_2"));
		yield* session.write(toolUse("Bash", { command: "ls" }, "toolu_1"));
		yield* session.write(toolRequest("Bash", { command: "ls" }));

		expect(yield* session.exit).toEqual([cancelled("toolu_1"), cancelled("toolu_2"), { endTurn: "agentExited" }]);
	});
});

testEverywhere("the text and the thinking of a message come together, and a new turn starts without them", (host) => {
	return Effect.gen(function* () {
		const session = yield* openTurn(host);
		const contentOf = Effect.fnUntraced(function* (...blocks: Parameters<typeof reply>) {
			return updatesOf(yield* session.write(reply(...blocks)), "session/message").map(({ content }) => content);
		});

		expect(yield* contentOf({ type: "thinking", thinking: "Let me think", signature: "s" })).toEqual([
			[{ type: "thinking", text: "Let me think" }],
		]);
		expect(yield* contentOf(text("The answer"))).toEqual([
			[{ type: "thinking", text: "Let me think" }, text("The answer")],
		]);

		yield* session.write(result());
		yield* session.prompt;

		expect(yield* contentOf(text("Another answer"))).toEqual([[text("Another answer")]]);
	});
});

testEverywhere("the first piece of a thought says when it started", (host) => {
	return Effect.gen(function* () {
		const session = yield* openTurn(host);
		const streamed = (event: JsonValue) => session.write({ type: "stream_event", event });
		const piece = (thinking: string) => {
			return streamed({ type: "content_block_delta", delta: { type: "thinking_delta", thinking } });
		};

		yield* streamed({ type: "message_start", message: { id: "msg_1" } });
		host.setTime(1000);
		yield* streamed({ type: "content_block_start", content_block: { type: "thinking", thinking: "" } });
		host.setTime(7000);

		const pieces = [...(yield* piece("Let me ")), ...(yield* piece("see"))];

		expect(updatesOf(pieces, "session/messageChunk").map(({ content }) => content)).toEqual([
			{ type: "thinking", text: "Let me ", startedAt: 1000 },
			{ type: "thinking", text: "see" },
		]);
	});
});

testEverywhere("a failed tool call makes no diff", (host) => {
	return Effect.gen(function* () {
		const session = yield* openTurn(host);

		yield* session.write(toolUse("Write", { file_path: "/work/notes.txt", content: "one" }));

		const failed = yield* session.write(toolResult("No space left", true));

		expect(kindsOf(failed)).toEqual(["session/toolCall"]);
		expect(updatesOf(failed, "session/toolCall")[0]?.status).toBe("failed");
	});
});

testEverywhere("what a subagent writes is left out when no call of the session started it", (host) => {
	return Effect.gen(function* () {
		const session = yield* openTurn(host);

		for (const message of [reply(text("Hello")), toolUse("Bash", { command: "ls" }), toolResult("Done")])
			expect(yield* session.write(Object.assign({}, message, { parent_tool_use_id: "toolu_9" }))).toEqual([]);
	});
});

testEverywhere("a line that the driver cannot read changes nothing", (host) => {
	return Effect.gen(function* () {
		yield* openTurn(host);

		for (const line of [
			"not JSON",
			"",
			"[1, 2, 3]",
			'{"no":"type"}',
			'{"type":"rate_limit_event","anything":1}',
			'{"type":"system","subtype":"hook_started"}',
			'{"type":"assistant","message":5}',
		])
			expect(yield* host.output("session-1", line)).toEqual([]);

		const after = yield* host.output("session-1", JSON.stringify(reply(text("Still here"))));

		expect(kindsOf(after)).toEqual(["session/message"]);
	});
});
