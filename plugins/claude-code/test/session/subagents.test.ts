import type { JsonValue } from "@jade/plugin-sdk/server";

import { expect } from "bun:test";

import { Effect } from "effect";

import { kindsOf, openTurn, reply, testEverywhere, toolRequest, toolResult, toolUse, updatesOf } from "../support.ts";

/** A message of the subagent that the call `toolu_9` started. */
const inside = (message: JsonValue) => Object.assign({}, message, { parent_tool_use_id: "toolu_9" });

const agent = toolUse("Agent", { description: "Look for the tests", prompt: "Find them" }, "toolu_9");

testEverywhere("a tool that a subagent calls is a call inside the one that started the subagent", (host) => {
	return Effect.gen(function* () {
		const session = yield* openTurn(host);

		yield* session.write(agent);

		expect(updatesOf(yield* session.write(inside(toolUse("Bash", { command: "ls" }))), "session/toolCall")).toEqual([
			{
				kind: "session/toolCall",
				session: "session-1",
				toolCall: "toolu_1",
				parent: "toolu_9",
				title: "ls",
				command: { text: "ls" },
				category: "execute",
				status: "running",
				locations: [],
			},
		]);

		expect(updatesOf(yield* session.write(toolRequest("Bash", { command: "ls" })), "session/toolCall")).toMatchObject([
			{ toolCall: "toolu_1", status: "pending" },
		]);

		expect(updatesOf(yield* session.write(inside(toolResult("a.ts"))), "session/toolCall")).toMatchObject([
			{ toolCall: "toolu_1", status: "completed", content: [{ type: "text", text: "a.ts" }] },
		]);
	});
});

testEverywhere("a subagent of a subagent names the call of its own", (host) => {
	return Effect.gen(function* () {
		const session = yield* openTurn(host);

		yield* session.write(agent);
		yield* session.write(inside(toolUse("Agent", { description: "Read them" }, "toolu_10")));

		const deeper = Object.assign({}, toolUse("Read", { file_path: "/a.ts" }), { parent_tool_use_id: "toolu_10" });

		expect(updatesOf(yield* session.write(deeper), "session/toolCall")).toMatchObject([{ parent: "toolu_10" }]);
	});
});

testEverywhere("the text, the usage and the plan of a subagent are not those of the session", (host) => {
	return Effect.gen(function* () {
		const session = yield* openTurn(host);

		yield* session.write(agent);

		const usage = { input_tokens: 5000, output_tokens: 1 };
		const text = { type: "assistant", message: { id: "msg_2", content: [{ type: "text", text: "Hello" }], usage } };
		const todos = [{ content: "Look", status: "in_progress" }];

		expect(yield* session.write(inside(text))).toEqual([]);
		expect(kindsOf(yield* session.write(inside(toolUse("TodoWrite", { todos }))))).toEqual(["session/toolCall"]);

		const ending = yield* session.write({ type: "result", total_cost_usd: 1 });

		expect(updatesOf(ending, "session/usage")).toMatchObject([{ usage: { cost: { amount: 1 } } }]);
		expect(JSON.stringify(ending)).not.toContain("5001");
	});
});

testEverywhere("a subagent that goes on in the background is left out once its call ended", (host) => {
	return Effect.gen(function* () {
		const session = yield* openTurn(host);

		yield* session.write(agent);
		yield* session.write(toolResult("Started in the background", false, "toolu_9"));

		expect(yield* session.write(inside(toolUse("Bash", { command: "ls" })))).toEqual([]);
		expect(yield* session.write(inside(reply({ type: "text", text: "Hello" })))).toEqual([]);
	});
});
