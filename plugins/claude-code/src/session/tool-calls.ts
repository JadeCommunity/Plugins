import type { MessageOf, ToolInput, ToolResult } from "../messages.ts";
import type { Plan, ToolCallStatus } from "@jade/plugin-sdk/contract";

import { Session } from "@jade/plugin-sdk/server";
import { Context, Effect, Layer, Option, Ref } from "effect";

import { resultText } from "../content.ts";
import { planAfter, planOfCall, restorePlan } from "../plan.ts";
import { describe, isHidden } from "../tools/description.ts";
import { diffOf } from "../tools/diffs.ts";

type ToolCall = {
	readonly name: string;
	readonly input: ToolInput;

	/** The call that started the subagent which made this one. */
	readonly parent: string | undefined;
};

type Blocks = NonNullable<MessageOf<"assistant">["message"]["content"]>;

/** How a call shows that needs the permission of the person. */
const permissionStatuses = { waits: "pending", allowed: "running", refused: "cancelled" } as const;

/** The tool calls of a session, with the plan and the diffs that they make. */
export class ToolCalls extends Context.Service<
	ToolCalls,
	{
		/**
		 * The model called tools, or the subagent that the call `parent` started. Claude Code runs them at once, unless it asks
		 * for permission.
		 *
		 * A subagent that works in the background goes on after its call ended, and then it is no part of a turn, so its calls
		 * are left out.
		 */
		readonly start: (content: Blocks, parent?: string) => Effect.Effect<void>;

		/**
		 * A call waits for the permission of the person, or got their answer. A call that they do not see gets no status,
		 * because a status alone would add a tool call without a title.
		 */
		readonly onPermission: (toolCall: string, state: keyof typeof permissionStatuses) => Effect.Effect<void>;

		/** Claude Code gave the model the results of tools. */
		readonly onResults: (message: MessageOf<"user">) => Effect.Effect<void>;

		/** Ends the calls of the turn that have no result. */
		readonly close: Effect.Effect<void>;
	}
>()("@jade/claude-code/session/ToolCalls") {
	/** The host shows `storedPlan` already. */
	public static readonly layer = (storedPlan: Plan) => {
		return Layer.effect(
			ToolCalls,
			Effect.gen(function* () {
				const session = yield* Session;

				/** The calls that the person sees and that have no result yet. */
				const calls = new Map<string, ToolCall>();

				/** Those of them that the person refused. Claude Code still gives a result for them, which says so. */
				const refusedCalls = new Set<string>();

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
					const call = calls.get(toolCall);

					if (call === undefined) return;

					calls.delete(toolCall);

					const { name, input, parent } = call;
					const endStatus = result.is_error === true ? "failed" : "completed";
					const status = refusedCalls.delete(toolCall) ? "cancelled" : endStatus;
					const text = resultText(result);

					yield* session.publish({
						kind: "session/toolCall",
						toolCall,
						status,
						content: text === "" ? undefined : [{ type: "text", text }],
					});

					if (status !== "completed") return;

					const diff = diffOf(toolCall, name, input);

					if (Option.isSome(diff)) yield* session.publish({ kind: "session/diff", ...diff.value });

					// The plan of a subagent is its own.
					if (parent === undefined) yield* publishPlan(planAfter(yield* Ref.get(plan), name, input, text));
				});

				return ToolCalls.of({
					start: Effect.fnUntraced(function* (content, parent) {
						if (parent !== undefined && !calls.has(parent)) return;

						for (const block of content) {
							if (block.type !== "tool_use" || isHidden(block.name)) continue;

							const { id: toolCall, name, input = null } = block;
							const appearance = describe(name, input);

							yield* session.publish({ kind: "session/toolCall", toolCall, parent, ...appearance, status: "running" });

							if (parent === undefined) yield* publishPlan(planOfCall(name, input));

							calls.set(toolCall, { name, input, parent });
						}
					}),

					onPermission: Effect.fnUntraced(function* (toolCall, state) {
						if (!calls.has(toolCall)) return;

						if (state === "refused") refusedCalls.add(toolCall);

						yield* publishStatus(toolCall, permissionStatuses[state]);
					}),

					onResults: ({ message }) => Effect.forEach(message.content ?? [], end, { discard: true }),

					close: Effect.gen(function* () {
						const open = [...calls.keys()].toSorted();

						refusedCalls.clear();
						calls.clear();

						for (const toolCall of open) yield* publishStatus(toolCall, "cancelled");
					}),
				});
			}),
		);
	};
}
