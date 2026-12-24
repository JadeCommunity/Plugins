import { expect, test } from "bun:test";

import { assistantStart, openSession, refusal, success } from "../support.ts";

const settled = { type: "agent_settled", aborted: false };

/** A session whose turn runs. */
async function openRunning() {
	const session = await openSession();

	await session.command({ prompt: "Do it." });

	return session;
}

test("a process that exits in the middle of a turn ends it", async () => {
	const { exit } = await openRunning();

	expect(await exit()).toEqual([{ endTurn: "agentExited" }]);
});

test("a process that exits between turns ends nothing", async () => {
	const { exit } = await openSession();

	expect(await exit()).toEqual([]);
});

test("the end of a run that Pi retries does not end the turn", async () => {
	const { receive } = await openRunning();

	expect(await receive({ type: "agent_end", messages: [], willRetry: true })).toEqual([]);
	expect(await receive(settled)).toEqual([{ endTurn: "turnEnded" }]);
});

test("a turn that reached the limit of the output ends with that reason", async () => {
	const { receive } = await openRunning();

	await receive(assistantStart(3));
	await receive({
		type: "message_end",
		message: { role: "assistant", content: [], stopReason: "length", timestamp: 3 },
	});

	expect(await receive(settled)).toEqual([{ endTurn: "limitReached" }]);
});

test("a Pi that settles when no turn runs ends nothing", async () => {
	const { receive } = await openSession();

	expect(await receive(settled)).toEqual([]);
});

test("a prompt that Pi rejects shows its error and ends the turn", async () => {
	const { receive } = await openRunning();

	expect(await receive(refusal("prompt", "Agent is already processing."))).toMatchObject([
		{ emit: { kind: "session/message", content: [{ text: "Agent is already processing." }] } },
		{ endTurn: "refused" },
	]);
});

test("a prompt without text ends the turn, and Pi does not get it", async () => {
	const { command } = await openSession();

	expect(await command({ prompt: [] })).toMatchObject([
		{ emit: { content: [{ text: "The prompt has no text, and Pi takes only text." }] } },
		{ endTurn: "refused" },
	]);
});

test("a command of an extension that Pi handled ends the turn, because it starts no run", async () => {
	const { receive } = await openRunning();

	expect(await receive(success("prompt", { disposition: "handled" }))).toEqual([{ endTurn: "turnEnded" }]);
});
