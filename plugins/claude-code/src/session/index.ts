import type { ClaudeMessage, MessageOf } from "../messages.ts";
import type { AgentSession, SessionStart, SettingValues } from "@jade/plugin-sdk/server";

import { withParts } from "@jade/plugin-sdk/server";
import { Effect, Layer } from "effect";

import { contextRequest } from "../requests.ts";
import { Configuration } from "./configuration.ts";
import { ContextUsage } from "./context-usage.ts";
import { Conversation } from "./conversation.ts";
import { launchOf } from "./launch.ts";
import { Permissions } from "./permissions.ts";
import { Questions } from "./questions.ts";
import { Requests } from "./requests.ts";
import { ToolCalls } from "./tool-calls.ts";
import { Turn } from "./turn.ts";

/** The parts of a session. Each one keeps its own state, and uses those of the lines below it. */
const partsOf = (start: SessionStart<SettingValues>) => {
	return Turn.layer.pipe(
		Layer.provideMerge(Layer.mergeAll(Conversation.layer, Permissions.layer)),
		Layer.provideMerge(
			Layer.mergeAll(ToolCalls.layer(start.plan), Configuration.layer(start), Questions.layer, ContextUsage.layer),
		),
		Layer.provideMerge(Requests.layer),
	);
};

/**
 * Starts or resumes a session of Claude Code in stream-json. It gives the parts of the session the messages of Claude Code
 * and what the person does.
 */
export const openSession = Effect.fnUntraced(
	function* (start: SessionStart<SettingValues>) {
		const configuration = yield* Configuration;
		const toolCalls = yield* ToolCalls;
		const conversation = yield* Conversation;
		const permissions = yield* Permissions;
		const questions = yield* Questions;
		const contextUsage = yield* ContextUsage;
		const turn = yield* Turn;

		/** Claude Code asks whether it may use a tool. The tool that asks questions becomes those questions. */
		const onRequest = Effect.fnUntraced(function* ({ request_id: identifier, request }: MessageOf<"control_request">) {
			if (request.subtype !== "can_use_tool") return;

			if (!(yield* questions.ask(identifier, request))) yield* permissions.ask(identifier, request);
		});

		/**
		 * What a subagent does shows as tool calls inside the one that started it. The session model has no place for what it
		 * writes.
		 */
		const onSubagentMessage = (message: ClaudeMessage, parent: string) => {
			switch (message.type) {
				case "assistant":
					return toolCalls.start(message.message.content ?? [], parent);
				case "user":
					return toolCalls.onResults(message);
				default:
					return Effect.void;
			}
		};

		const onTurnMessage = (message: Exclude<ClaudeMessage, MessageOf<"control_response">>) => {
			switch (message.type) {
				case "system":
					return configuration.onSystem(message);
				case "stream_event":
					return conversation.onPiece(message);
				case "assistant":
					return message.error === "authentication_failed" ? turn.endForSignIn : conversation.onBlocks(message);
				case "user":
					return toolCalls.onResults(message);
				case "control_request":
					return onRequest(message);
				case "result":
					return turn.finish(message);
				case "unrecognized":
					return Effect.void;
			}
		};

		const opened: AgentSession<ClaudeMessage> = {
			...launchOf(start),

			onMessage: Effect.fnUntraced(function* (message) {
				// The answer to a request of the driver belongs to no turn, so a cancelled one does not hold it back.
				if (message.type === "control_response") {
					const part = message.response.request_id === contextRequest ? contextUsage : configuration;

					return yield* part.onAnswer(message.response);
				}

				if (yield* turn.discards(message)) return;

				const parent = "parent_tool_use_id" in message ? message.parent_tool_use_id : undefined;

				yield* parent ? onSubagentMessage(message, parent) : onTurnMessage(message);
			}),

			onPrompt: turn.start,
			onCancel: turn.cancel,
			onPermissionAnswer: permissions.answer,
			onQuestionAnswer: questions.answer,
			onConfigurationChange: configuration.change,
			onExit: () => turn.exit,
		};

		return opened;
	},
	(opened, start) => withParts(opened, partsOf(start)),
);
