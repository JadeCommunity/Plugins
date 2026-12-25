import type { Count } from "../src/context-count.ts";
import type { ConversationMessage } from "../src/messages.ts";

import { expect, test } from "bun:test";

import { countOf, emptyCount, partsOf, totalOf, withMessage } from "../src/context-count.ts";

/** A text that is estimated at `tokens` tokens. */
const words = (tokens: number) => "word".repeat(tokens);

const user = (tokens: number, timestamp = 1): ConversationMessage => {
	return { role: "user", content: [{ type: "text", text: words(tokens) }], timestamp };
};

const result = (tokens: number, timestamp = 1): ConversationMessage => {
	return { role: "toolResult", content: [{ type: "text", text: words(tokens) }], timestamp };
};

/** An answer of the model after which the context holds `totalTokens`, of which it wrote `output`. */
function answer(
	content: ConversationMessage["content"],
	usage: { totalTokens: number; output: number; reasoning?: number },
	members: Partial<ConversationMessage> = {},
): ConversationMessage {
	return { role: "assistant", content, usage, model: "one", timestamp: 1, ...members };
}

const system: ConversationMessage = {
	role: "system",
	content: "",
	sections: {
		preamble: words(100),
		tools: words(20),
		project_context: words(200),
		skills: words(80),
		cwd: words(10),
	},
	toolsAdded: [
		{ name: "read", description: words(98), parameters: {} },
		{ name: "mcp__search__find", description: words(48) },
	],
	timestamp: 1,
};

/** The tokens of each part of a count. */
function tokensOf(count: Count) {
	const parts = partsOf(count, totalOf(count) ?? 0);

	return Object.fromEntries(parts.map(({ kind, tokens }) => [kind, tokens]));
}

test("the first request is shared out by the lengths of what it holds", () => {
	const count = [system, user(40), answer(words(5), { totalTokens: 1220, output: 20 })].reduce(withMessage, emptyCount);
	const tokens = tokensOf(count);

	// The request has 1,200 tokens where the lengths say about 600, so each part takes about twice its estimate.
	expect(tokens.systemPrompt).toBeWithin(210, 230);
	expect(tokens.systemTools).toBeWithin(230, 245);
	expect(tokens.mcpTools).toBeWithin(98, 110);
	expect(tokens.projectInstructions).toBeWithin(390, 405);
	expect(tokens.skills).toBeWithin(155, 165);
	expect(tokens.messages).toBeWithin(95, 105);
	expect(tokens.toolUses).toBeUndefined();
	expect(Object.values(tokens).reduce((sum, one) => sum + one, 0)).toBe(1220);
});

test("what a request has more than the last one is what came in between, whatever its length says", () => {
	const call = { type: "toolCall", name: "read", arguments: { path: "a" } } as const;

	const count = [
		user(10),
		answer([{ type: "thinking", thinking: "Hm" }, call], { totalTokens: 100, output: 50, reasoning: 30 }),
		result(10),
		answer(words(2), { totalTokens: 1000, output: 100 }),
	].reduce(withMessage, emptyCount);

	expect(tokensOf(count)).toEqual({ messages: 50 + 30 + 100, toolUses: 20 + 800 });
});

test("the thoughts that a provider leaves out of the next request are no longer counted", () => {
	const count = [
		user(10),
		answer([{ type: "thinking", thinking: "Hm" }], { totalTokens: 1010, output: 1000, reasoning: 900 }),
		result(50),
		answer(words(1), { totalTokens: 170, output: 10 }),
	].reduce(withMessage, emptyCount);

	expect(tokensOf(count)).toEqual({ messages: 10 + 100 + 10, toolUses: 50 });
});

test("another model counts in tokens of its own, so the parts keep their proportion", () => {
	const count = [
		user(10),
		answer(words(1), { totalTokens: 100, output: 0 }),
		result(100),
		answer(words(1), { totalTokens: 200, output: 0 }),
		user(0),
		answer(words(1), { totalTokens: 400, output: 0 }, { model: "two" }),
	].reduce(withMessage, emptyCount);

	expect(tokensOf(count)).toEqual({ messages: 200, toolUses: 200 });
});

test("a request that lost something keeps the proportion too", () => {
	const count = [
		user(300),
		answer(words(1), { totalTokens: 300, output: 0 }),
		result(300),
		answer(words(1), { totalTokens: 600, output: 0 }),
		answer(words(1), { totalTokens: 200, output: 0 }),
	].reduce(withMessage, emptyCount);

	expect(tokensOf(count)).toEqual({ messages: 100, toolUses: 100 });
});

test("a tool that only the scripts of codemode can call is counted once", () => {
	const declaration = "### `read`\nReads a file";
	const count = withMessage(emptyCount, { ...system, sections: { codemode: declaration } });

	expect(partsOf(count, 1000).map(({ kind }) => kind)).toEqual(["systemTools", "mcpTools"]);
	expect(partsOf(count, 1000)[0]?.tokens).toBeLessThan(200);
});

test("a count of every message is the one that came message by message", () => {
	const messages = [
		system,
		user(40),
		answer([{ type: "toolCall", name: "read", arguments: {} }], { totalTokens: 900, output: 30 }),
		result(70),
		answer(words(5), { totalTokens: 1100, output: 20, reasoning: 5 }),
	];

	expect(countOf(messages)).toEqual(messages.reduce(withMessage, emptyCount));
});

test("after a compaction, the totals of the answers from before it do not hold", () => {
	const kept = answer(words(10), { totalTokens: 90_000, output: 10 }, { timestamp: 5 });
	const summary: ConversationMessage = { role: "compactionSummary", summary: words(90), timestamp: 9 };
	const count = countOf([{ ...system, timestamp: 9 }, summary, kept, result(20, 6)]);

	expect(totalOf(count)).toBeUndefined();
	expect(partsOf(count, 700).reduce((sum, { tokens }) => sum + tokens, 0)).toBe(700);

	const next = withMessage(count, answer(words(1), { totalTokens: 1010, output: 10 }, { timestamp: 12 }));

	expect(totalOf(next)).toBe(1010);
});

test("an image counts, a command that the person keeps from the model does not, and every part is an estimate", () => {
	const count = countOf([
		{ role: "user", content: [{ type: "image" }], timestamp: 1 },
		{ role: "bashExecution", command: words(5), output: words(50), excludeFromContext: true, timestamp: 1 },
	]);

	expect(count.added.messages).toBe(1200);
	expect(partsOf(count, 300)).toEqual([{ kind: "messages", tokens: 300, estimated: true }]);
});
