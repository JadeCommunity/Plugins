import type { ClaudeMessage, MessageOf } from "../messages.ts";
import type { AgentSession, SessionStart, SettingValues } from "@jade/plugin-sdk/server";

import { Effect } from "effect";

import { contextRequest } from "../requests.ts";
import { makeConfiguration } from "./configuration.ts";
import { ContextUsage } from "./context-usage.ts";
import { makeConversation } from "./conversation.ts";
import { makeDetails } from "./details.ts";
import { launchOf } from "./launch.ts";
import { makePermissions } from "./permissions.ts";
import { makeQuestions } from "./questions.ts";
import { makeRequests } from "./requests.ts";
import { makeToolCalls } from "./tool-calls.ts";
import { makeTurn } from "./turn.ts";

/**
 * Starts or resumes a session of Claude Code in stream-json.
 *
 * Each part of the session keeps its own state, and this module gives them the messages of Claude Code and what the
 * person does.
 */
export const openSession = Effect.fn("ClaudeCode.openSession")(function* (start: SessionStart<SettingValues>) {
	const requests = yield* makeRequests;
	const configuration = yield* makeConfiguration(requests, start.model);
	const onSystem = yield* makeDetails(configuration, start.agentSession);
	const toolCalls = yield* makeToolCalls(start.plan);
	const conversation = yield* makeConversation(toolCalls);
	const permissions = yield* makePermissions(toolCalls);
	const questions = yield* makeQuestions;
	const contextUsage = yield* ContextUsage.pipe(Effect.provide(ContextUsage.layer));
	const turn = yield* makeTurn({ requests, toolCalls, conversation, contextUsage, permissions, questions });

	/** Claude Code asks whether it may use a tool. The tool that asks questions becomes those questions. */
	const onRequest = Effect.fnUntraced(function* ({ request_id: identifier, request }: MessageOf<"control_request">) {
		if (request.subtype !== "can_use_tool") return;

		const isQuestion = yield* questions.ask(identifier, request);

		if (!isQuestion) yield* permissions.ask(identifier, request);
	});

	/** The answer to a request of the driver. */
	const onAnswer = ({ response }: MessageOf<"control_response">) => {
		return response.request_id === contextRequest ? contextUsage.onAnswer(response) : configuration.onAnswer(response);
	};

	/**
	 * What a subagent does shows as tool calls inside the one that started it. The session model has no place for what it
	 * writes.
	 */
	const onSubagentMessage = (message: ClaudeMessage, parent: string) => {
		switch (message.type) {
			case "assistant":
				return toolCalls.startIn(parent, message.message.content);
			case "user":
				return toolCalls.onResults(message);
			default:
				return Effect.void;
		}
	};

	const onTurnMessage = (message: Exclude<ClaudeMessage, MessageOf<"control_response">>) => {
		switch (message.type) {
			case "system":
				return onSystem(message);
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
			if (message.type === "control_response") return yield* onAnswer(message);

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
});
