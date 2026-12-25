import type { MessageOf, PiMessage, StreamEvent } from "../messages.ts";
import type { AgentSession, SessionStart, SettingValues } from "@jade/plugin-sdk/server";

import { Session } from "@jade/plugin-sdk/server";
import { Effect } from "effect";

import { startArguments } from "./arguments.ts";
import { makeCommands } from "./commands.ts";
import { makeConfiguration, modelOption, thinkingLevelOption } from "./configuration.ts";
import { ContextUsage } from "./context-usage.ts";
import { makeConversation } from "./conversation.ts";
import { makeDialogs } from "./dialogs.ts";
import { makeNotices } from "./notices.ts";
import { promptOf } from "./prompt.ts";
import { makeResponses } from "./responses.ts";
import { makeToolCalls } from "./tool-calls.ts";
import { makeTurn } from "./turn.ts";

/**
 * Starts or resumes a session of Pi in its RPC mode.
 *
 * Each part of the session keeps its own state, and this module gives them the messages of Pi and what the person does.
 */
export const openSession = Effect.fn("Pi.openSession")(function* (start: SessionStart<SettingValues>) {
	const session = yield* Session;
	const commands = yield* makeCommands;
	const configuration = yield* makeConfiguration;
	const notices = yield* makeNotices;
	const turn = yield* makeTurn;
	const toolCalls = yield* makeToolCalls;
	const dialogs = yield* makeDialogs;
	const conversation = yield* makeConversation(notices);

	const contextUsage = yield* ContextUsage.pipe(
		Effect.provide(ContextUsage.layer({ configuration, commands, resumes: start.agentSession !== undefined })),
	);

	const onResponse = yield* makeResponses({ commands, configuration, contextUsage, notices, turn });

	const resetTurn = Effect.andThen(conversation.reset, toolCalls.reset);

	const onStreamEvent = (event: StreamEvent) => {
		switch (event.type) {
			case "text_delta":
				return conversation.publishPiece("text", event.delta);
			case "thinking_start":
				return conversation.startThought;
			case "thinking_delta":
				return conversation.publishPiece("thinking", event.delta);
			case "toolcall_start":
				return toolCalls.announce(event.id, event.toolName);
			case "toolcall_end":
				return toolCalls.describe(event.toolCall.id, event.toolCall.name, event.toolCall.arguments ?? null);
			case "unrecognized":
				return Effect.void;
		}
	};

	/** Pi has no retry, compaction or queued message left to run, so the turn ends here. */
	const onSettled = Effect.fnUntraced(function* ({ aborted = false }: MessageOf<"agent_settled">) {
		yield* conversation.showError;

		const reason = aborted ? "cancelled" : yield* conversation.stopReason;

		yield* resetTurn;
		yield* turn.end(reason);
	});

	const onName = ({ name }: MessageOf<"session_info_changed">) => {
		return name === undefined || name === null
			? Effect.void
			: session.publish({ kind: "session/details", title: name });
	};

	const onMessage = (message: PiMessage) => {
		switch (message.type) {
			case "response":
				return onResponse(message);
			case "message_start":
				return conversation.start(message.message);
			case "message_update":
				return onStreamEvent(message.assistantMessageEvent);
			case "message_end":
				return Effect.andThen(conversation.end(message.message), contextUsage.onMessage(message.message));
			case "tool_execution_start":
				return toolCalls.start(message);
			case "tool_execution_update":
				return toolCalls.update(message);
			case "tool_execution_end":
				return toolCalls.end(message);
			case "agent_end":
				return message.willRetry === true ? Effect.void : conversation.showError;
			case "agent_settled":
				return onSettled(message);
			case "compaction_end":
				return message.result ? contextUsage.onCompaction(message.result) : Effect.void;
			case "session_info_changed":
				return onName(message);
			case "thinking_level_changed":
				return configuration.update({ thinkingLevel: message.level });
			case "extension_ui_request":
				return dialogs.ask(message);
			case "unrecognized":
				return Effect.void;
		}
	};

	yield* commands.send("get_state");
	yield* commands.send("get_available_models");
	yield* commands.send("get_available_thinking_levels");
	yield* commands.send("get_commands");
	yield* contextUsage.start;

	const opened: AgentSession<PiMessage> = {
		arguments: startArguments(start),

		onMessage,

		onPrompt: Effect.fnUntraced(function* (content) {
			const prompt = promptOf(content);

			yield* turn.start;
			yield* resetTurn;

			if (prompt !== undefined) return yield* commands.sendInOrder("prompt", prompt);

			yield* notices.show("The prompt has neither a text nor an image.");
			yield* turn.end("refused");
		}),

		// The turn of a run ends when Pi settles, so what the run still prints reaches a session that works. A prompt that
		// Pi has not got yet has no run, so its turn ends at once.
		onCancel: Effect.gen(function* () {
			yield* dialogs.cancel;

			if (yield* commands.dropPrompt) return yield* turn.endWithoutRun;

			yield* commands.send("abort");
		}),

		onQuestionAnswer: ({ question, answer }) => dialogs.answer(question, answer),

		onConfigurationChange: Effect.fnUntraced(function* ({ option, value }) {
			if (value.type !== "select") return;

			if (option === thinkingLevelOption)
				return yield* commands.sendInOrder("set_thinking_level", { level: value.value });

			const model = option === modelOption ? yield* configuration.findModel(value.value) : undefined;

			if (model !== undefined)
				yield* commands.sendInOrder("set_model", { provider: model.provider, modelId: model.id });
		}),

		onExit: () => turn.end("agentExited"),
	};

	return opened;
});
