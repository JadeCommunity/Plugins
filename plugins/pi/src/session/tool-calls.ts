import type { MessageOf, ToolArguments } from "../messages.ts";
import type { ToolCallStatus } from "@jade/plugin-sdk/contract";

import { Session } from "@jade/plugin-sdk/server";
import { Effect, HashMap, Option, Ref } from "effect";

import { toolOutput } from "../content.ts";
import { categoryOf, locationsOf, titleOf } from "../tools/description.ts";
import { diffsOf } from "../tools/diffs.ts";

/** The tool calls of a session. */
export type ToolCalls = Effect.Success<typeof makeToolCalls>;

/** Makes the tool calls of a session, which the model writes first and Pi runs then. */
export const makeToolCalls = Effect.gen(function* () {
	const session = yield* Session;

	/** The arguments of the calls that Pi told of and that did not end. They are null while they still stream. */
	const calls = yield* Ref.make(HashMap.empty<string, ToolArguments>());

	const publishStatus = (toolCall: string, status: ToolCallStatus) => {
		return session.publish({ kind: "session/toolCall", toolCall, status });
	};

	/** The arguments of a call are complete, so it gets the title, the category and the files that they give. */
	const describe = Effect.fnUntraced(function* (
		toolCall: string,
		name: string,
		parameters: ToolArguments,
		parent?: string,
	) {
		yield* Ref.update(calls, HashMap.set(toolCall, parameters));

		yield* session.publish({
			kind: "session/toolCall",
			toolCall,
			parent,
			title: titleOf(name, parameters),
			category: categoryOf(name),
			locations: locationsOf(parameters),
		});
	});

	return {
		/** The model started to write a call. Until its arguments are complete, its title is the name of the tool. */
		announce: Effect.fnUntraced(function* (toolCall: string, name: string) {
			yield* Ref.update(calls, HashMap.set<string, ToolArguments>(toolCall, null));

			yield* session.publish({
				kind: "session/toolCall",
				toolCall,
				title: name,
				category: categoryOf(name),
				status: "pending",
			});
		}),

		describe,

		start: Effect.fnUntraced(function* (execution: MessageOf<"tool_execution_start">) {
			const { toolCallId, toolName, args = null, parentToolCallId } = execution;

			// Pi announces the calls of the model before it runs them, and not those that another tool makes.
			if (!HashMap.has(yield* Ref.get(calls), toolCallId))
				yield* describe(toolCallId, toolName, args, parentToolCallId ?? undefined);

			yield* publishStatus(toolCallId, "running");
		}),

		/** The tool wrote a part of its output, such as a command that still runs. */
		update: Effect.fnUntraced(function* ({ toolCallId, partialResult }: MessageOf<"tool_execution_update">) {
			if (!partialResult) return;

			yield* session.publish({
				kind: "session/toolCall",
				toolCall: toolCallId,
				status: "running",
				content: toolOutput(partialResult),
			});
		}),

		/** The tool ended. A file that it changed becomes a diff. */
		end: Effect.fnUntraced(function* (execution: MessageOf<"tool_execution_end">) {
			const { toolCallId, toolName, result, isError = false, args = null } = execution;

			yield* session.publish({
				kind: "session/toolCall",
				toolCall: toolCallId,
				status: isError ? "failed" : "completed",
				content: result ? toolOutput(result) : undefined,
			});

			const parameters = HashMap.get(yield* Ref.getAndUpdate(calls, HashMap.remove(toolCallId)), toolCallId);

			if (isError) return;

			for (const diff of diffsOf(
				toolCallId,
				toolName,
				Option.getOrElse(parameters, () => args),
			))
				yield* session.publish({ kind: "session/diff", ...diff });
		}),

		/** Forgets the calls of the turn. */
		reset: Ref.set(calls, HashMap.empty<string, ToolArguments>()),
	};
});
