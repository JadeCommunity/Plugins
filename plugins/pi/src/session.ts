import type { Configuration } from "./configuration.ts";
import type { ConversationMessage, MessageOf, PiMessage, StreamEvent, ToolArguments } from "./messages.ts";
import type { StopReason } from "@jade/plugin-sdk/contract";
import type { AgentSession, JsonValue, SessionStart } from "@jade/plugin-sdk/server";

import { Session } from "@jade/plugin-sdk/server";
import { Effect, Option, Ref, Schema } from "effect";

import { configurationOptions } from "./configuration.ts";
import { AvailableCommands, AvailableModels, AvailableThinkingLevels, State } from "./messages.ts";
import { categoryOf, contentOf, locationsOf, outputOf, titleOf } from "./tools.ts";

/** Starts or resumes a session of Pi in its RPC mode. A resumed session is one that Pi finds in its own files. */
export const openSession = Effect.fn("Pi.openSession")(function* (start: SessionStart<unknown>) {
	const session = yield* Session;

	const lastCommand = yield* Ref.make(0);
	const configuration = yield* Ref.make<Configuration>({ models: [], levels: [] });
	const cost = yield* Ref.make(0);

	/** Whether a turn runs. The host starts one with a prompt, and the driver ends it. */
	const running = yield* Ref.make(false);

	/** The identifier of the assistant message that streams now. */
	const streaming = yield* Ref.make(Option.none<string>());

	/** The tool calls that Pi announced, so that a call that it runs without that gets a title too. */
	const announced = yield* Ref.make<ReadonlySet<string>>(new Set());

	/** Sends a command. Pi repeats its identifier in the answer. */
	const command = Effect.fnUntraced(function* (type: string, members: Record<string, JsonValue> = {}) {
		const number = yield* Ref.updateAndGet(lastCommand, (last) => last + 1);

		yield* session.send({ id: `jade-${number}`, type, ...members });
	});

	const configure = Effect.fnUntraced(function* (change: Partial<Configuration>) {
		const options = configurationOptions(yield* Ref.updateAndGet(configuration, (last) => ({ ...last, ...change })));

		if (options.length > 0)
			yield* session.publish({ kind: "session/configurationOptions", configurationOptions: options });
	});

	const endTurn = Effect.fnUntraced(function* (reason: StopReason) {
		yield* Ref.set(streaming, Option.none());
		yield* Ref.set(announced, new Set<string>());

		if (yield* Ref.getAndSet(running, false)) yield* session.endTurn(reason);
	});

	const onResponse = Effect.fnUntraced(
		function* (response: MessageOf<"response">) {
			if (!response.success) return;

			switch (response.command) {
				case "get_state": {
					const { model, thinkingLevel, sessionId, sessionName } = yield* read(State, response.data);

					yield* session.publish({ kind: "session/details", agentSession: sessionId, title: sessionName });

					return yield* configure({ model: model ?? undefined, thinkingLevel });
				}
				case "get_available_models":
					return yield* configure(yield* read(AvailableModels, response.data));
				case "get_available_thinking_levels":
					return yield* configure(yield* read(AvailableThinkingLevels, response.data));
				case "get_commands": {
					const { commands } = yield* read(AvailableCommands, response.data);
					const slashCommands = commands.map(({ name, description = "" }) => ({ name, description }));

					return yield* session.publish({ kind: "session/slashCommands", slashCommands });
				}
			}
		},
		Effect.catchTag("NoSuchElementError", () =>
			Effect.logWarning("An answer of Pi does not have the data that it should."),
		),
	);

	const onStreamEvent = Effect.fnUntraced(function* (event: StreamEvent) {
		switch (event.type) {
			case "text_delta":
				return yield* publishChunk("text", event.delta);
			case "thinking_delta":
				return yield* publishChunk("thinking", event.delta);
			case "toolcall_start":
				return yield* session.publish({
					kind: "session/toolCall",
					toolCall: event.id,
					title: event.toolName,
					category: categoryOf(event.toolName),
					status: "pending",
				});
			case "toolcall_end":
				return yield* announce(event.toolCall.id, event.toolCall.name, event.toolCall.arguments);
		}
	});

	const publishChunk = Effect.fnUntraced(function* (type: "text" | "thinking", text: string) {
		const message = yield* Ref.get(streaming);

		if (Option.isNone(message)) return;

		yield* session.publish({
			kind: "session/messageChunk",
			message: message.value,
			role: "assistant",
			content: { type, text },
		});
	});

	const announce = Effect.fnUntraced(function* (toolCall: string, tool: string, toolArguments: ToolArguments) {
		yield* Ref.update(announced, (calls) => new Set([...calls, toolCall]));

		yield* session.publish({
			kind: "session/toolCall",
			toolCall,
			title: titleOf(tool, toolArguments),
			category: categoryOf(tool),
			locations: locationsOf(toolArguments),
		});
	});

	/** The end of a message has its whole content, which replaces what the pieces built. */
	const onMessageEnd = Effect.fnUntraced(function* (message: ConversationMessage) {
		if (message.role !== "assistant") return;

		const content = contentOf(message.content);
		const identifier = Option.getOrElse(yield* Ref.getAndSet(streaming, Option.none()), () => identifierOf(message));

		if (content.length > 0)
			yield* session.publish({ kind: "session/message", message: identifier, role: "assistant", content });

		if (message.usage === undefined || message.usage.totalTokens === 0) return;

		const total = message.usage.cost?.total ?? 0;
		const amount = yield* Ref.updateAndGet(cost, (last) => last + total);
		const { model } = yield* Ref.get(configuration);

		yield* session.publish({
			kind: "session/usage",
			usage: {
				usedTokens: message.usage.totalTokens,
				contextWindow: model?.contextWindow,
				cost: amount > 0 ? { amount, currency: "USD" } : undefined,
			},
		});
	});

	const onToolStart = Effect.fnUntraced(function* (execution: MessageOf<"tool_execution_start">) {
		const { toolCallId, toolName } = execution;

		// Pi announces a tool call before it runs it, but nothing needs that to hold.
		if (!(yield* Ref.get(announced)).has(toolCallId)) yield* announce(toolCallId, toolName, execution.args ?? {});

		yield* session.publish({ kind: "session/toolCall", toolCall: toolCallId, status: "running" });
	});

	const onMessage = Effect.fnUntraced(function* (message: PiMessage) {
		switch (message.type) {
			case "response":
				return yield* onResponse(message);
			case "message_start":
				if (message.message.role !== "assistant") return;

				return yield* Ref.set(streaming, Option.some(identifierOf(message.message)));
			case "message_update":
				return yield* onStreamEvent(message.assistantMessageEvent);
			case "message_end":
				return yield* onMessageEnd(message.message);
			case "tool_execution_start":
				return yield* onToolStart(message);
			case "tool_execution_update":
				if (message.partialResult === undefined) return;

				return yield* session.publish({
					kind: "session/toolCall",
					toolCall: message.toolCallId,
					status: "running",
					content: outputOf(message.partialResult),
				});
			case "tool_execution_end":
				return yield* session.publish({
					kind: "session/toolCall",
					toolCall: message.toolCallId,
					status: message.isError === true ? "failed" : "completed",
					content: message.result && outputOf(message.result),
				});
			case "agent_settled":
				return yield* endTurn(message.aborted === true ? "cancelled" : "turnEnded");
		}
	});

	yield* command("get_state");
	yield* command("get_available_models");
	yield* command("get_available_thinking_levels");
	yield* command("get_commands");

	const opened: AgentSession<PiMessage> = {
		arguments: ["--mode", "rpc", ...(start.agentSession === undefined ? [] : ["--session", start.agentSession])],

		onMessage,

		onPrompt: Effect.fnUntraced(function* (content) {
			const text = content.flatMap((block) => (block.type === "text" ? [block.text] : [])).join("\n");

			yield* Ref.set(running, true);
			yield* command("prompt", { message: text });
		}),

		// The turn ends when Pi settles, so what the run still prints reaches a session that works.
		onCancel: command("abort"),

		onExit: () => endTurn("agentExited"),
	};

	return opened;
});

/** The data of an answer, when it has the members that the driver reads. */
function read<Value>(schema: Schema.Decoder<Value>, data: MessageOf<"response">["data"]) {
	return Effect.fromOption(Schema.decodeUnknownOption(schema)(data));
}

function identifierOf(message: ConversationMessage): string {
	return `assistant-${message.timestamp}`;
}
