import type { JsonValue } from "@jade/plugin-sdk/server";

import { expect } from "bun:test";

import { Effect } from "effect";

import { answerTo, kindsOf, openTurn, refusalOf, result, testEverywhere, updatesOf, writtenBy } from "../support.ts";

const request = {
	type: "control_request",
	request_id: "jade-context",
	request: { subtype: "get_context_usage", detail: "summary" },
};

const used = result({ total_cost_usd: 0.5, modelUsage: { opus: { contextWindow: 200_000 } } });

const usageIn = (actions: Parameters<typeof updatesOf>[0]) => {
	return updatesOf(actions, "session/usage").map(({ usage }) => usage);
};

/** The rows of `/context` as the documentation of the Agent SDK has them, for a context of 1,000 tokens. */
const rows = [
	{ id: "system_prompt", name: "System prompt", tokens: 100, kind: "used" },
	{ id: "system_tools", name: "System tools", tokens: 200, kind: "used" },
	{ id: "mcp_tools", name: "MCP tools", tokens: 50, kind: "used" },
	{ id: "mcp_instructions", name: "MCP instructions", tokens: 25, kind: "used" },
	{ id: "mcp_tools_deferred", name: "MCP tools (deferred)", tokens: 9000, kind: "deferred", isDeferred: true },
	{ id: "custom_agents", name: "Custom agents", tokens: 25, kind: "used" },
	{ id: "memory_files", name: "Memory files", tokens: 100, kind: "used" },
	{ id: "skills", name: "Skills", tokens: 0, kind: "used" },
	{ id: "messages", name: "Messages", tokens: 500, kind: "used" },
	{ id: "autocompact_buffer", name: "Autocompact buffer", tokens: 33_000, kind: "buffer" },
	{ id: "free_space", name: "Free space", tokens: 166_000, kind: "free" },
].map((row) => ({ ...row, color: "inactive" }));

const breakdown = {
	toolCallTokens: 40,
	toolResultTokens: 260,
	attachmentTokens: 0,
	assistantMessageTokens: 100,
	userMessageTokens: 50,
	redirectedContextTokens: 0,
	unattributedTokens: 50,
	toolCallsByType: [{ name: "Bash", callTokens: 40, resultTokens: 260 }],
	attachmentsByType: [],
};

function contextAnswer(members: Record<string, JsonValue> = {}): JsonValue {
	return answerTo("jade-context", { categories: rows, totalTokens: 1000, maxTokens: 200_000, ...members });
}

testEverywhere("the driver asks for the parts of the context after a turn, and says them once they come", (host) => {
	return Effect.gen(function* () {
		const session = yield* openTurn(host);
		const ending = yield* session.write(used);

		expect(kindsOf(ending)).toEqual(["session/usage", "write", "endTurn"]);
		expect(writtenBy(ending)).toEqual([request]);

		expect(usageIn(yield* session.write(contextAnswer({ messageBreakdown: breakdown })))).toEqual([
			{
				usedTokens: 1000,
				contextWindow: 200_000,
				cost: { amount: 0.5, currency: "USD" },
				parts: [
					{ kind: "systemPrompt", tokens: 100, estimated: true },
					{ kind: "systemTools", tokens: 200, estimated: true },
					{ kind: "mcpTools", tokens: 50, estimated: true },
					{ kind: "other", name: "MCP instructions", tokens: 25, estimated: true },
					{ kind: "other", name: "Custom agents", tokens: 25, estimated: true },
					{ kind: "projectInstructions", tokens: 100, estimated: true },
					{ kind: "messages", tokens: 200, estimated: true },
					{ kind: "toolUses", tokens: 300, estimated: true },
				],
			},
		]);
	});
});

testEverywhere("the parts add up to the tokens in use, also when the rows of Claude Code do not", (host) => {
	return Effect.gen(function* () {
		const session = yield* openTurn(host);

		yield* session.write(used);

		const [usage] = usageIn(yield* session.write(contextAnswer({ totalTokens: 1501 }))) as [
			{ usedTokens: number; parts: { kind: string; tokens: number }[] },
		];

		expect(usage.parts.reduce((sum, { tokens }) => sum + tokens, 0)).toBe(1501);
		expect(usage.usedTokens).toBe(1501);
		expect(usage.parts.at(-1)?.kind).toBe("messages");
	});
});

testEverywhere("the last parts stand in until the next answer, with the tokens of the new turn", (host) => {
	return Effect.gen(function* () {
		const session = yield* openTurn(host);

		yield* session.write(used);
		yield* session.write(contextAnswer({ categories: [rows[0] ?? null, rows[8] ?? null], totalTokens: 600 }));
		yield* session.prompt;

		const message = { id: "msg_1", content: [], usage: { input_tokens: 1200, output_tokens: 0 } };

		yield* session.write({ type: "assistant", message });

		expect(usageIn(yield* session.write(used))).toMatchObject([
			{
				usedTokens: 1200,
				parts: [
					{ kind: "systemPrompt", tokens: 200 },
					{ kind: "messages", tokens: 1000 },
				],
			},
		]);
	});
});

testEverywhere("a Claude Code that does not know the request gives the usage without parts", (host) => {
	return Effect.gen(function* () {
		const session = yield* openTurn(host);

		expect(usageIn(yield* session.write(used))).toMatchObject([{ cost: { amount: 0.5 }, parts: [] }]);
		expect(yield* session.write(refusalOf("jade-context"))).toEqual([]);
		expect(yield* session.write(answerTo("jade-context", { categories: "none" }))).toEqual([]);
	});
});
