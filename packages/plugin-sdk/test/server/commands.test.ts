import type { Command } from "../../src/server/generated/jade-host-driver.d.ts";

import { afterEach, expect, spyOn, test } from "bun:test";

import { Effect } from "effect";

import { Session } from "../../src/server/index.ts";
import { serverWith, sessionWith, start, written } from "./support.ts";

afterEach(() => {
	spyOn(console, "warn").mockRestore();
});

/** A driver that sends back what each of its functions got. */
const echo = serverWith(() => {
	return Effect.gen(function* () {
		const { send } = yield* Session;

		return sessionWith({
			onPrompt: send,
			onCancel: send("cancel"),
			onPermissionAnswer: ({ request, option }) => send([request, option]),
			onQuestionAnswer: ({ question, answer }) => send([question, answer]),
			onConfigurationChange: ({ option, value }) => send([option, value]),
		});
	});
});

const commands: Array<{ command: Command; sent: string }> = [
	{
		command: {
			tag: "prompt",
			val: '[{"type":"text","text":"hello"},{"type":"image","mediaType":"image/png","data":"AAAA"},{"type":"file"}]',
		},
		sent: '[{"text":"hello","type":"text"},{"data":"AAAA","mediaType":"image/png","type":"image"},{"type":"unrecognized"}]',
	},
	{ command: { tag: "cancel" }, sent: '"cancel"' },
	{ command: { tag: "answer-permission", val: { request: "p", option: "yes" } }, sent: '["p","yes"]' },
	{
		command: { tag: "answer-question", val: { question: "q", answer: '{"type":"text","text":"blue"}' } },
		sent: '["q",{"text":"blue","type":"text"}]',
	},
	{
		command: { tag: "change-configuration", val: { option: "model", value: '{"type":"select","value":"small"}' } },
		sent: '["model",{"value":"small","type":"select"}]',
	},
];

for (const { command, sent } of commands) {
	test(`the driver gets the command ${command.tag} decoded`, async () => {
		await start(echo);

		expect(await echo.driver.onCommand("session-1", command)).toEqual([written(sent)]);
	});
}

test("a command that the driver has no function for does nothing, and the log says so", async () => {
	const warn = spyOn(console, "warn").mockImplementation(() => {});
	const server = serverWith(() => Effect.succeed(sessionWith({})));

	await start(server);

	const answer = { tag: "answer-permission" as const, val: { request: "p", option: "yes" } };

	expect(await server.driver.onCommand("session-1", answer)).toEqual([]);
	expect(warn).toHaveBeenCalledWith("The driver has no onPermissionAnswer, so what the person did had no effect.");
});
