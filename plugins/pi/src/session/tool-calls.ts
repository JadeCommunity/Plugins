import type { MessageOf, ToolArguments } from "../messages.ts";
import type { ToolCallStatus } from "@jade/plugin-sdk/contract";

import { Session } from "@jade/plugin-sdk/server";
import { Context, Effect, Layer } from "effect";

import { toolOutput } from "../content.ts";
import { categoryOf, commandOf, locationsOf, startedSessionOf, titleOf } from "../tools/description.ts";
import { diffsOf } from "../tools/diffs.ts";

/** The tool calls of a session, which the model writes first and Pi runs then. */
export class ToolCalls extends Context.Service<
	ToolCalls,
	{
		/** The model started to write a call. Until its arguments are complete, its title is the name of the tool. */
		readonly announce: (toolCall: string, name: string) => Effect.Effect<void>;

		/** The arguments of a call are complete, so it gets the title, the command, the category and the files that they give. */
		readonly describe: (
			toolCall: string,
			name: string,
			parameters: ToolArguments,
			parent?: string,
		) => Effect.Effect<void>;

		readonly start: (execution: MessageOf<"tool_execution_start">) => Effect.Effect<void>;

		/** The tool wrote a part of its output, such as a command that still runs. */
		readonly update: (execution: MessageOf<"tool_execution_update">) => Effect.Effect<void>;

		/** The tool ended. A file that it changed becomes a diff. */
		readonly end: (execution: MessageOf<"tool_execution_end">) => Effect.Effect<void>;

		/** Forgets the calls of the turn. */
		readonly reset: Effect.Effect<void>;
	}
>()("@jade/pi/session/ToolCalls") {
	public static readonly layer = Layer.effect(
		ToolCalls,
		Effect.gen(function* () {
			const session = yield* Session;

			/** The arguments of the calls that Pi told of and that did not end. They are null while they still stream. */
			const calls = new Map<string, ToolArguments>();

			const publishStatus = (toolCall: string, status: ToolCallStatus) => {
				return session.publish({ kind: "session/toolCall", toolCall, status });
			};

			const describe = Effect.fnUntraced(function* (
				toolCall: string,
				name: string,
				parameters: ToolArguments,
				parent?: string,
			) {
				calls.set(toolCall, parameters);

				yield* session.publish({
					kind: "session/toolCall",
					toolCall,
					parent,
					title: titleOf(name, parameters),
					command: commandOf(name, parameters),
					category: categoryOf(name),
					locations: locationsOf(parameters),
				});
			});

			return ToolCalls.of({
				describe,

				announce: Effect.fnUntraced(function* (toolCall, name) {
					calls.set(toolCall, null);

					yield* session.publish({
						kind: "session/toolCall",
						toolCall,
						title: name,
						category: categoryOf(name),
						status: "pending",
					});
				}),

				start: Effect.fnUntraced(function* ({ toolCallId, toolName, args = null, parentToolCallId }) {
					// Pi announces the calls of the model before it runs them, and not those that another tool makes.
					if (!calls.has(toolCallId)) yield* describe(toolCallId, toolName, args, parentToolCallId ?? undefined);

					yield* publishStatus(toolCallId, "running");
				}),

				update: Effect.fnUntraced(function* ({ toolCallId, partialResult }) {
					if (!partialResult) return;

					yield* session.publish({
						kind: "session/toolCall",
						toolCall: toolCallId,
						status: "running",
						content: toolOutput(partialResult),
					});
				}),

				end: Effect.fnUntraced(function* ({ toolCallId, toolName, result, isError = false, args = null }) {
					yield* session.publish({
						kind: "session/toolCall",
						toolCall: toolCallId,
						status: isError ? "failed" : "completed",
						content: result ? toolOutput(result) : undefined,
						startedSession: result ? startedSessionOf(toolName, result) : undefined,
					});

					const parameters = calls.get(toolCallId);

					calls.delete(toolCallId);

					if (isError) return;

					for (const diff of diffsOf(toolCallId, toolName, parameters === undefined ? args : parameters))
						yield* session.publish({ kind: "session/diff", ...diff });
				}),

				reset: Effect.sync(() => calls.clear()),
			});
		}),
	);
}
