import type { JsonValue } from "@jade/plugin-sdk/server";

import { expect } from "bun:test";

import { Effect } from "effect";

import { kindsOf, openTurn, result, testEverywhere, toolRequest, toolResult, toolUse, writtenBy } from "../support.ts";

const input = { command: "ls -la", description: "List the files" };

/** The answer of the driver to the request `request-1`. */
function answer(response: JsonValue) {
	return { type: "control_response", response: { subtype: "success", request_id: "request-1", response } };
}

const allowed = answer({ behavior: "allow", updatedInput: input });
const refused = answer({ behavior: "deny", message: "The person refused this request." });

testEverywhere("a request waits until the person answers it, whatever Claude Code writes meanwhile", (host) => {
	return Effect.gen(function* () {
		const session = yield* openTurn(host);

		yield* session.write(toolUse("Bash", input));

		const asked = yield* session.write(toolRequest("Bash", input));
		const later = yield* Effect.forEach(
			[
				toolRequest("Bash", input, "request-2"),
				toolUse("Read", { file_path: "/work/notes.txt" }, "toolu_2"),
				{ type: "system", subtype: "status", permissionMode: "bypassPermissions" },
				{ type: "control_cancel_request", request_id: "request-1" },
			],
			session.write,
		);

		expect(kindsOf(asked)).toEqual(["session/toolCall", "askPermission"]);
		expect(writtenBy([...asked, ...later.flat()])).toEqual([]);

		const answered = yield* session.command({ answerPermission: { request: "request-1", option: "allow" } });

		expect(writtenBy(answered)).toEqual([allowed]);
	});
});

testEverywhere("every tool asks the person, whatever it does", (host) => {
	return Effect.gen(function* () {
		const session = yield* openTurn(host);
		const tools = [
			"Read",
			"Glob",
			"Grep",
			"WebFetch",
			"TodoWrite",
			"TaskUpdate",
			"ToolSearch",
			"Task",
			"mcp__notes__read",
		];

		for (const tool of tools) {
			expect(kindsOf(yield* session.write(toolRequest(tool, { file_path: "/work/notes.txt" }, tool)))).toEqual([
				"askPermission",
			]);
		}
	});
});

testEverywhere("a request shows the whole command, and offers no answer that lasts", (host) => {
	return Effect.gen(function* () {
		const session = yield* openTurn(host);

		expect(yield* session.write(toolRequest("Bash", input))).toEqual([
			{
				askPermission: {
					identifier: "request-1",
					toolCall: "toolu_1",
					title: "Run ls -la",
					options: [
						{ identifier: "allow", name: "Allow", kind: "allowOnce" },
						{ identifier: "reject", name: "Reject", kind: "rejectOnce" },
					],
					status: "pending",
				},
			},
		]);
	});
});

testEverywhere("the end of a turn, a cancel and the exit leave a request without an answer", (host) => {
	return Effect.gen(function* () {
		for (const end of ["result", "cancel", "exit"] as const) {
			const session = yield* openTurn(host);

			yield* session.write(toolRequest("Bash", input));

			const ends = { result: session.write(result()), cancel: session.command("cancel"), exit: session.exit };
			const ended = yield* ends[end];

			expect(JSON.stringify(ended)).not.toContain("control_response");

			if (end === "exit") return;

			const late = yield* session.command({ answerPermission: { request: "request-1", option: "allow" } });

			expect(late).toEqual([]);
		}
	});
});

testEverywhere("an option that the request does not have leaves it waiting", (host) => {
	return Effect.gen(function* () {
		const session = yield* openTurn(host);

		yield* session.write(toolRequest("Bash", input));

		expect(yield* session.command({ answerPermission: { request: "request-1", option: "maybe" } })).toEqual([]);
		expect(yield* session.command({ answerPermission: { request: "request-2", option: "allow" } })).toEqual([]);

		const answered = yield* session.command({ answerPermission: { request: "request-1", option: "allow" } });
		const again = yield* session.command({ answerPermission: { request: "request-1", option: "allow" } });

		expect(writtenBy(answered)).toEqual([allowed]);
		expect(again).toEqual([]);
	});
});

testEverywhere("a refused tool call ends as cancelled and makes no diff", (host) => {
	return Effect.gen(function* () {
		const session = yield* openTurn(host);
		const write = { file_path: "/work/notes.txt", content: "one" };

		yield* session.write(toolUse("Write", write));
		yield* session.write(toolRequest("Write", write));

		const cancelled = { kind: "session/toolCall", session: "session-1", toolCall: "toolu_1", status: "cancelled" };

		expect(yield* session.command({ answerPermission: { request: "request-1", option: "reject" } })).toEqual([
			{ write: refused },
			{ emit: cancelled },
		]);
		expect(yield* session.write(toolResult("Refused", true))).toEqual([
			{ emit: { ...cancelled, content: [{ type: "text", text: "Refused" }] } },
		]);
	});
});

testEverywhere("an answer for a tool call that the person does not see shows none", (host) => {
	return Effect.gen(function* () {
		const session = yield* openTurn(host);

		for (const [option, written] of [
			["allow", allowed],
			["reject", refused],
		] as const) {
			const asked = yield* session.write(toolRequest("Bash", input));

			expect(kindsOf(asked)).toEqual(["askPermission"]);
			expect(yield* session.command({ answerPermission: { request: "request-1", option } })).toEqual([
				{ write: written },
			]);
		}
	});
});
