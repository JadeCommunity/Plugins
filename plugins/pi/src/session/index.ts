import type { MessageOf, PiMessage, StreamEvent } from "../messages.ts";
import type { AgentSession, SessionStart, SettingValues } from "@jade/plugin-sdk/server";

import { Session, withParts } from "@jade/plugin-sdk/server";
import { Effect, Layer } from "effect";

import { startArguments } from "./arguments.ts";
import { Commands } from "./commands.ts";
import { Configuration, modelOption, thinkingLevelOption } from "./configuration.ts";
import { ContextUsage } from "./context-usage.ts";
import { Conversation } from "./conversation.ts";
import { Dialogs } from "./dialogs.ts";
import { Notices } from "./notices.ts";
import { promptOf } from "./prompt.ts";
import { Responses } from "./responses.ts";
import { ToolCalls } from "./tool-calls.ts";
import { Turn } from "./turn.ts";

/** The parts of a session. Each one keeps its own state, and uses those of the lines below it. */
const partsOf = ({ agentSession }: SessionStart<SettingValues>) => {
	return Responses.layer.pipe(
		Layer.provideMerge(Layer.mergeAll(Conversation.layer, ContextUsage.layer(agentSession !== undefined))),
		Layer.provideMerge(
			Layer.mergeAll(Commands.layer, Configuration.layer, Dialogs.layer, Notices.layer, ToolCalls.layer, Turn.layer),
		),
	);
};

/**
 * Starts or resumes a session of Pi in its RPC mode. It gives the parts of the session the messages of Pi and what the
 * person does.
 */
export const openSession = Effect.fnUntraced(
	function* (start: SessionStart<SettingValues>) {
		const session = yield* Session;
		const commands = yield* Commands;
		const configuration = yield* Configuration;
		const notices = yield* Notices;
		const turn = yield* Turn;
		const toolCalls = yield* ToolCalls;
		const dialogs = yield* Dialogs;
		const conversation = yield* Conversation;
		const contextUsage = yield* ContextUsage;
		const responses = yield* Responses;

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

		const onMessage = (message: PiMessage) => {
			switch (message.type) {
				case "response":
					return responses.onResponse(message);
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
					return message.name == null ? Effect.void : session.publish({ kind: "session/details", title: message.name });
				case "thinking_level_changed":
					return configuration.update({ thinkingLevel: message.level });
				case "extension_ui_request":
					return dialogs.ask(message);
				case "unrecognized":
					return Effect.void;
			}
		};

		for (const command of ["get_state", "get_available_models", "get_available_thinking_levels", "get_commands"])
			yield* commands.send(command);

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

			onQuestionAnswer: dialogs.answer,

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
	},
	(opened, start) => withParts(opened, partsOf(start)),
);
