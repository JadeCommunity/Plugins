import type { JsonValue } from "@jade/plugin-sdk/server";
import type { HostAction } from "@jade/plugin-sdk/test";

import { expect, test } from "bun:test";

import { commandsIn, openSession, refusal, success } from "../support.ts";

const resumed = { agentSession: "earlier" };

const user = { role: "user", content: "Hello", timestamp: 1 };

/** An answer of the model after which the context holds `totalTokens`, of which it wrote 10. */
function answer(totalTokens: number, cost: number, timestamp = 2) {
	return {
		role: "assistant",
		content: [{ type: "text", text: "Hi" }],
		model: "one",
		usage: { totalTokens, output: 10, cost: { total: cost } },
		timestamp,
	};
}

const ended = (message: JsonValue) => ({ type: "message_end", message });

/** The usage that the actions publish. */
function usageIn(actions: ReadonlyArray<HostAction>) {
	return actions.flatMap((action) => {
		if (action === "stop" || !("emit" in action)) return [];

		const { kind, usage } = action.emit as { kind: string; usage?: unknown };

		return kind === "session/usage" && usage ? [usage] : [];
	});
}

test("each answer of the model says what fills the context", async () => {
	const { receive } = await openSession();

	await receive(ended(user));
	await receive(ended(answer(100, 0.5)));
	await receive(ended({ role: "toolResult", content: [{ type: "text", text: "A long file" }], timestamp: 3 }));

	expect(usageIn(await receive(ended(answer(400, 0.25))))).toEqual([
		{
			usedTokens: 400,
			cost: { amount: 0.75, currency: "USD" },
			parts: [
				{ kind: "messages", tokens: 110, estimated: true },
				{ kind: "toolUses", tokens: 290, estimated: true },
			],
		},
	]);
});

test("only a session that resumes asks Pi for its messages and its cost", async () => {
	const { launch: created } = await openSession();
	const { launch } = await openSession(resumed);

	expect(commandsIn(created.actions)).not.toContain("get_messages");
	expect(commandsIn(launch.actions).slice(-2)).toEqual(["get_session_stats", "get_messages"]);
});

test("a session that resumes goes on with the parts and the cost that it had", async () => {
	const { receive } = await openSession(resumed);

	expect(await receive(success("get_session_stats", { cost: 2 }))).toEqual([]);

	expect(usageIn(await receive(success("get_messages", { messages: [user, answer(100, 0.5)] })))).toMatchObject([
		{ usedTokens: 100, cost: { amount: 2 }, parts: [{ kind: "messages", tokens: 100 }] },
	]);

	expect(usageIn(await receive(ended(answer(150, 0.5))))).toMatchObject([
		{ usedTokens: 150, cost: { amount: 2.5 }, parts: [{ tokens: 150 }] },
	]);
});

test("a session that resumes without an answer in it says nothing new", async () => {
	const { receive } = await openSession(resumed);

	expect(await receive(success("get_messages", { messages: [user] }))).toEqual([]);
});

test("without the messages, the usage of a resumed session has no parts, and the person sees no error", async () => {
	const { receive, log } = await openSession(resumed);

	expect(await receive(refusal("get_messages", "Unknown command: get_messages"))).toEqual([]);
	expect(usageIn(await receive(ended(answer(100, 0.5))))).toMatchObject([{ usedTokens: 100, parts: [] }]);
	expect(log).toMatchObject([{ level: "warning", text: expect.stringContaining("Unknown command") }]);
});

test("a compaction makes the parts smaller, and the next answer settles them", async () => {
	const { receive } = await openSession();

	await receive(ended(user));
	await receive(ended({ role: "toolResult", content: "A long file", timestamp: 1 }));
	await receive(ended(answer(9000, 1)));

	const compaction = { estimatedTokensAfter: 700, usage: { cost: { total: 0.5 } } };
	const asked = await receive({ type: "compaction_end", result: compaction });

	expect(commandsIn(asked)).toEqual(["get_messages"]);
	expect(usageIn(asked)).toEqual([]);

	const messages = [{ role: "compactionSummary", summary: "They read a file.", timestamp: 5 }, answer(9000, 1)];
	const compacted = usageIn(await receive(success("get_messages", { messages })));

	expect(compacted).toMatchObject([
		{ usedTokens: 700, cost: { amount: 1.5 }, parts: [{ kind: "messages", tokens: 700 }] },
	]);

	expect(usageIn(await receive(ended(answer(1000, 1, 6))))).toMatchObject([
		{ usedTokens: 1000, cost: { amount: 2.5 }, parts: [{ kind: "messages", tokens: 1000 }] },
	]);
});

test("a compaction that failed changes nothing", async () => {
	const { receive } = await openSession();

	expect(await receive({ type: "compaction_end", aborted: true })).toEqual([]);
	expect(await receive({ type: "compaction_end", errorMessage: "Nothing to compact" })).toEqual([]);
});
