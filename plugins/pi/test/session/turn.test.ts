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

test("a turn whose last message failed ends without a reason, and one that Pi tried again with success has one", async () => {
	const { receive } = await openRunning();

	const end = (stopReason: string, timestamp: number) => ({
		type: "message_end",
		message: { role: "assistant", content: [], stopReason, errorMessage: "Overloaded", timestamp },
	});

	await receive(assistantStart(3));
	await receive(end("error", 3));

	expect(await receive(settled)).toMatchObject([
		{ emit: { kind: "session/message", content: [{ text: "Overloaded" }] } },
		{ endTurn: null },
	]);

	const retried = await openRunning();

	await retried.receive(assistantStart(3));
	await retried.receive(end("error", 3));
	await retried.receive(assistantStart(4));
	await retried.receive(end("stop", 4));

	expect(await retried.receive(settled)).toEqual([{ endTurn: "turnEnded" }]);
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

test("the images of a prompt follow its text, both in the order of the person", async () => {
	const { command } = await openSession();

	const prompt = [
		{ type: "text", text: "Before" },
		{ type: "image", mediaType: "image/png", data: "AAAA" },
		{ type: "text", text: "Between" },
		{ type: "image", mediaType: "image/jpeg", data: "BBBB" },
	] as const;

	expect(await command({ prompt })).toEqual([
		{
			write: {
				id: "jade-5",
				type: "prompt",
				message: "Before\n\nBetween",
				images: [
					{ type: "image", data: "AAAA", mimeType: "image/png" },
					{ type: "image", data: "BBBB", mimeType: "image/jpeg" },
				],
			},
		},
	]);
});

test("a prompt without a text and without an image ends the turn, and Pi does not get it", async () => {
	const { command } = await openSession();

	expect(await command({ prompt: [] })).toMatchObject([
		{ emit: { content: [{ text: "The prompt has neither a text nor an image." }] } },
		{ endTurn: "refused" },
	]);
});

test("a command of an extension that Pi handled ends the turn, because it starts no run", async () => {
	const { receive } = await openRunning();

	expect(await receive(success("prompt", { disposition: "handled" }))).toEqual([{ endTurn: "turnEnded" }]);
});
