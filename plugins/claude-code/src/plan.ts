import type { ToolInput } from "./messages.ts";
import type { Plan, PlanEntry } from "@jade/plugin-sdk/contract";

import { itemsThatFit, textsOf, whenFits } from "@jade/plugin-sdk/contract";
import { Option, Schema } from "effect";

/** The input of `TodoWrite`. */
const readTodos = Schema.decodeUnknownOption(
	Schema.Struct({ todos: itemsThatFit(Schema.Struct({ content: Schema.String, status: whenFits(Schema.String) })) }),
);

/**
 * The plan that the host stored for the session, so that what Claude Code changes of its earlier tasks applies (D-0098).
 *
 * An entry that was stored without an identifier gets its position plus one, which is the number of the task unless
 * Claude Code deleted one before it.
 */
export function restorePlan({ entries }: Plan): Plan {
	return {
		entries: entries.map(({ identifier, content, status }, index) => {
			return { ...entryOf(content, status), identifier: identifier ?? String(index + 1) };
		}),
	};
}

/** The plan after Claude Code called a tool, or nothing when the call changes none. `TodoWrite` has the whole list. */
export function planOfCall(name: string, input: ToolInput): Plan | undefined {
	const list = name === "TodoWrite" ? Option.getOrUndefined(readTodos(input)) : undefined;

	return list && { entries: list.todos.map(({ content, status }) => entryOf(content, statusOf(status))) };
}

/**
 * The plan after a call returned, or nothing when it changed none. A task counts only from here on, because the number
 * that Claude Code gives it is in the result.
 */
export function planAfter(plan: Plan, name: string, input: ToolInput, result: string): Plan | undefined {
	if (name === "TaskCreate") return withTask(plan, input, result);

	if (name === "TaskUpdate") return withChange(plan, input);

	return undefined;
}

function withTask({ entries }: Plan, input: ToolInput, result: string): Plan | undefined {
	const { subject } = textsOf(input);

	if (subject === undefined) return undefined;

	// The result reads `Task #1 created successfully: Write the test`.
	const identifier = /^[^#]*#(\d+)/.exec(result)?.[1] ?? String(entries.length + 1);

	return { entries: [...entries, { ...entryOf(subject), identifier }] };
}

function withChange({ entries }: Plan, input: ToolInput): Plan | undefined {
	const { taskId, status, subject } = textsOf(input);
	const position = taskId === undefined ? -1 : entries.findIndex(({ identifier }) => identifier === taskId);
	const entry = entries[position];

	if (entry === undefined) return undefined;

	if (status === "deleted") return { entries: entries.toSpliced(position, 1) };

	const changed = {
		...entry,
		content: subject ?? entry.content,
		status: status === undefined ? entry.status : statusOf(status),
	};

	return { entries: entries.with(position, changed) };
}

/** Claude Code has no priorities, so every entry has the one in the middle. */
function entryOf(content: string, status: PlanEntry["status"] = "pending"): PlanEntry {
	return { content, priority: "medium", status };
}

function statusOf(status: string | undefined): PlanEntry["status"] {
	if (status === "in_progress") return "running";

	return status === "completed" ? "completed" : "pending";
}
