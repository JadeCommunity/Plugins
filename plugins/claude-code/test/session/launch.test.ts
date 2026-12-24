import { expect } from "bun:test";

import { Effect } from "effect";

import { openSession, testEverywhere, writtenBy } from "../support.ts";

const everySession = [
	"--print",
	"--output-format",
	"stream-json",
	"--input-format",
	"stream-json",
	"--verbose",
	"--include-partial-messages",
	"--permission-prompt-tool",
	"stdio",
	"--thinking-display",
	"summarized",
];

testEverywhere("a session starts on what the person picked, and a resumed one on its own", (host) => {
	return Effect.gen(function* () {
		const picks = [
			{ start: {}, added: [] },
			{ start: { agentSession: "claude-1" }, added: ["--resume", "claude-1"] },
			{ start: { model: { model: "haiku" } }, added: ["--model", "haiku"] },
			{ start: { model: { model: "default", effort: "high" } }, added: ["--effort", "high"] },
			{
				start: { model: { model: "haiku", effort: "low" }, mode: "acceptEdits" },
				added: ["--model", "haiku", "--effort", "low", "--permission-mode", "acceptEdits"],
			},
		];

		for (const { start, added } of picks) {
			const { launch } = yield* openSession(host, start);

			expect(launch.arguments).toEqual([...everySession, ...added]);
			expect(launch.environment).toEqual({ CLAUDE_CODE_ENABLE_TODO_TOOLS: "1" });
		}
	});
});

testEverywhere("the mode of the person holds from the start of the process, also the default one", (host) => {
	return Effect.gen(function* () {
		for (const mode of ["default", "plan", "bypassPermissions"]) {
			const session = yield* openSession(host, { mode });
			const beforeTheTurn = JSON.stringify(writtenBy([...session.launch.actions, ...(yield* session.prompt)]));

			expect(session.launch.arguments.slice(-2)).toEqual(["--permission-mode", mode]);
			expect(beforeTheTurn).not.toContain("set_permission_mode");
		}
	});
});

testEverywhere("a session asks for the effort only when the person picked none", (host) => {
	return Effect.gen(function* () {
		const request = (identifier: string, subtype: string) => {
			return { type: "control_request", request_id: identifier, request: { subtype } };
		};

		const plain = yield* openSession(host);
		const picked = yield* openSession(host, { model: { model: "default", effort: "high" } });

		expect(writtenBy(plain.launch.actions)).toEqual([
			request("jade-1", "initialize"),
			request("jade-settings", "get_settings"),
		]);
		expect(writtenBy(picked.launch.actions)).toEqual([request("jade-1", "initialize")]);
	});
});
