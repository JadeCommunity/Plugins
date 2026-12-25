import type { MessageOf, ToolInput, ToolResult } from "../messages.ts";
import type { Plan, ToolCallStatus } from "@jade/plugin-sdk/contract";

import { Session } from "@jade/plugin-sdk/server";
import { Effect, Option, Ref } from "effect";

import { resultText, toolResults } from "../content.ts";
import { planAfter, planOfCall, restorePlan } from "../plan.ts";
import { describe, isHidden } from "../tools/description.ts";
import { diffOf } from "../tools/diffs.ts";
import { makeEntries } from "./entries.ts";

/** The tool calls of a session. */
export type ToolCalls = Effect.Success<ReturnType<typeof makeToolCalls>>;

type ToolCall = {
	readonly name: string;
	readonly input: ToolInput;

	/** The call that started the subagent which made this one. */
	readonly parent?: string | undefined;
};

type Blocks = MessageOf<"assistant">["message"]["content"];

/** How a call shows that needs the permission of the person. */
const permissionStatuses = { waits: "pending", allowed: "running", refused: "cancelled" } as const;

/** Makes the tool calls of a session, with the plan and the diffs that they make. The host shows `storedPlan` already. */
export const makeToolCalls = Effect.fnUntraced(function* (storedPlan: Plan) {
	const session = yield* Session;

	/** The calls that the person sees and that have no result yet. */
	const calls = yield* makeEntries<ToolCall>();

	/** Those of them that the person refused. Claude Code still gives a result for them, which says so. */
	const refusedCalls = yield* makeEntries<true>();

	const plan = yield* Ref.make(restorePlan(storedPlan));

	const publishStatus = (toolCall: string, status: ToolCallStatus) => {
		return session.publish({ kind: "session/toolCall", toolCall, status });
	};

	const publishPlan = Effect.fnUntraced(function* (changed: Plan | undefined) {
		if (changed === undefined) return;

		yield* Ref.set(plan, changed);
		yield* session.publish({ kind: "session/plan", ...changed });
	});

	const end = Effect.fnUntraced(function* (result: ToolResult) {
		const toolCall = result.tool_use_id;
		const call = yield* calls.take(toolCall);

		if (Option.isNone(call)) return;

		const { name, input, parent } = call.value;
		const refused = Option.isSome(yield* refusedCalls.take(toolCall));
		const status = refused ? "cancelled" : statusOf(result);
		const text = resultText(result);

		yield* session.publish({
			kind: "session/toolCall",
			toolCall,
			status,
			content: text === "" ? undefined : [{ type: "text", text }],
		});

		if (status !== "completed") return;

		const diff = diffOf(toolCall, name, input);

		if (diff !== undefined) yield* session.publish({ kind: "session/diff", ...diff });

		// The plan of a subagent is its own.
		if (parent === undefined) yield* publishPlan(planAfter(yield* Ref.get(plan), name, input, text));
	});

	/** A call of a tool that the person sees starts. */
	const show = Effect.fnUntraced(function* (toolCall: string, call: ToolCall) {
		const { name, input, parent } = call;

		if (isHidden(name)) return;

		yield* session.publish({ kind: "session/toolCall", toolCall, parent, ...describe(name, input), status: "running" });

		if (parent === undefined) yield* publishPlan(planOfCall(name, input));

		yield* calls.set(toolCall, call);
	});

	return {
		/** The model called a tool. Claude Code runs it at once, unless it asks for permission. */
		start: (toolCall: string, name: string, input: ToolInput) => show(toolCall, { name, input }),

		/**
		 * The subagent that the call `parent` started called tools. One that works in the background goes on after its call
		 * ended, and then it is no part of a turn, so its calls are left out.
		 */
		startIn: Effect.fnUntraced(function* (parent: string, content: Blocks = []) {
			if (Option.isNone(yield* calls.find(parent))) return;

			for (const block of content) {
				if (block.type === "tool_use") yield* show(block.id, { name: block.name, input: block.input ?? null, parent });
			}
		}),

		/**
		 * A call waits for the permission of the person, or got their answer. A call that they do not see gets no status,
		 * because a status alone would add a tool call without a title.
		 */
		onPermission: Effect.fnUntraced(function* (toolCall: string, state: keyof typeof permissionStatuses) {
			if (Option.isNone(yield* calls.find(toolCall))) return;

			if (state === "refused") yield* refusedCalls.set(toolCall, true);

			yield* publishStatus(toolCall, permissionStatuses[state]);
		}),

		/** Claude Code gave the model the results of tools. */
		onResults: ({ message }: MessageOf<"user">) => {
			return Effect.forEach(toolResults(message.content), end, { discard: true });
		},

		/** Ends the calls of the turn that have no result. */
		close: Effect.gen(function* () {
			yield* refusedCalls.clear;

			for (const toolCall of yield* calls.clear) yield* publishStatus(toolCall, "cancelled");
		}),
	};
});

function statusOf(result: ToolResult): "completed" | "failed" {
	return result.is_error === true ? "failed" : "completed";
}
