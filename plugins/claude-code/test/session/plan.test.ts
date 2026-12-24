import type { Plan } from "@jade/plugin-sdk/contract";
import type { JsonValue } from "@jade/plugin-sdk/server";
import type { TestHost } from "@jade/plugin-sdk/test";

import { expect } from "bun:test";

import { Effect } from "effect";

import { openTurn, testEverywhere, toolResult, toolUse, updatesOf } from "../support.ts";

type Status = Plan["entries"][number]["status"];

function step(identifier: string | undefined, content: string, status: Status) {
	const entry = { content, priority: "medium" as const, status };

	return identifier === undefined ? entry : { ...entry, identifier };
}

/** The plans that show when a resumed session with the plan `entries` calls a tool for its tasks. */
const callTool = Effect.fnUntraced(function* (
	host: TestHost.TestHost,
	entries: Plan["entries"],
	call: { tool: string; input: JsonValue; result: string },
) {
	const session = yield* openTurn(host, { agentSession: "claude-1", plan: { entries } });
	const called = yield* session.write(toolUse(call.tool, call.input));
	const returned = yield* session.write(toolResult(call.result));

	return {
		whenCalled: updatesOf(called, "session/plan").map((update) => update.entries),
		whenReturned: updatesOf(returned, "session/plan").map((update) => update.entries),
	};
});

const completeSecond = {
	tool: "TaskUpdate",
	input: { taskId: "2", status: "completed" },
	result: "Updated task #2 status",
};

testEverywhere("the list of TodoWrite is the plan as soon as Claude Code calls it", (host) => {
	return Effect.gen(function* () {
		const todos = [
			{ content: "Write the test", status: "completed", activeForm: "Writing the test" },
			{ content: "Write the code", status: "in_progress", activeForm: "Writing the code" },
			{ content: "Run the checks", status: "pending", activeForm: "Running the checks" },
		];

		const plans = yield* callTool(host, [], { tool: "TodoWrite", input: { todos }, result: "Done" });

		expect(plans).toEqual({
			whenCalled: [
				[
					step(undefined, "Write the test", "completed"),
					step(undefined, "Write the code", "running"),
					step(undefined, "Run the checks", "pending"),
				],
			],
			whenReturned: [],
		});
	});
});

testEverywhere("a resumed session does not publish its plan again", (host) => {
	return Effect.gen(function* () {
		const launch = yield* host.start({
			session: "session-1",
			agent: "claude-code",
			agentSession: "claude-1",
			plan: { entries: [step("1", "Write one", "completed")] },
		});

		expect(updatesOf(launch.actions, "session/plan")).toEqual([]);
	});
});

testEverywhere("a change of a task from before the restart applies to the stored plan (D-0098)", (host) => {
	return Effect.gen(function* () {
		const stored = [step("1", "Write one", "completed"), step("2", "Write two", "pending")];

		expect(yield* callTool(host, stored, completeSecond)).toEqual({
			whenCalled: [],
			whenReturned: [[step("1", "Write one", "completed"), step("2", "Write two", "completed")]],
		});
	});
});

testEverywhere("a stored plan finds a task by its number after a deletion", (host) => {
	return Effect.gen(function* () {
		const stored = [step("2", "Write two", "pending"), step("3", "Write three", "pending")];
		const { whenReturned } = yield* callTool(host, stored, completeSecond);

		expect(whenReturned).toEqual([[step("2", "Write two", "completed"), step("3", "Write three", "pending")]]);
	});
});

testEverywhere("a plan that was stored without numbers counts its tasks by position", (host) => {
	return Effect.gen(function* () {
		const stored = [step(undefined, "Write one", "completed"), step(undefined, "Write two", "pending")];
		const { whenReturned } = yield* callTool(host, stored, completeSecond);

		expect(whenReturned).toEqual([[step("1", "Write one", "completed"), step("2", "Write two", "completed")]]);
	});
});

testEverywhere("a new task gets the number of Claude Code, and a deleted one leaves the plan", (host) => {
	return Effect.gen(function* () {
		const stored = [step("4", "Write four", "completed")];

		const created = yield* callTool(host, stored, {
			tool: "TaskCreate",
			input: { subject: "Write seven" },
			result: "Task #7 created successfully: Write seven",
		});

		const deleted = yield* callTool(host, stored, {
			tool: "TaskUpdate",
			input: { taskId: "4", status: "deleted" },
			result: "Deleted task #4",
		});

		expect(created.whenReturned).toEqual([[step("4", "Write four", "completed"), step("7", "Write seven", "pending")]]);
		expect(deleted.whenReturned).toEqual([[]]);
	});
});

testEverywhere("a task that does not exist, and a call that fails, change nothing", (host) => {
	return Effect.gen(function* () {
		const unknown = yield* callTool(host, [], completeSecond);
		const session = yield* openTurn(host);

		yield* session.write(toolUse("TaskCreate", { subject: "Write one" }));

		const failed = yield* session.write(toolResult("Task #1 failed", true));

		expect(unknown.whenReturned).toEqual([]);
		expect(updatesOf(failed, "session/plan")).toEqual([]);
	});
});
