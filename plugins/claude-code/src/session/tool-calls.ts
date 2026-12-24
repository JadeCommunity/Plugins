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

type ToolCall = { readonly name: string; readonly input: ToolInput };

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

		const { name, input } = call.value;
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

		yield* publishPlan(planAfter(yield* Ref.get(plan), name, input, text));
	});

	return {
		/** The model called a tool. Claude Code runs it at once, unless it asks for permission. */
		start: Effect.fnUntraced(function* (toolCall: string, name: string, input: ToolInput) {
			if (isHidden(name)) return;

			yield* session.publish({ kind: "session/toolCall", toolCall, ...describe(name, input), status: "running" });
			yield* publishPlan(planOfCall(name, input));
			yield* calls.set(toolCall, { name, input });
		}),

		/**
		 * A call waits for the permission of the person, or got their answer. A call that they do not see, such as that of
		 * a subagent, gets no status, because a status alone would add a tool call without a title.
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
