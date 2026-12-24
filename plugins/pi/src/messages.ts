import { openEnumeration, openUnion } from "@jade/plugin-sdk/contract";
import { Schema } from "effect";

/** A member that Pi leaves out or sets to null when it has nothing to say. */
function maybe<Value extends Schema.Constraint>(value: Value) {
	return Schema.optionalKey(Schema.NullOr(value));
}

/** A model that Pi can use. */
export const Model = Schema.Struct({
	id: Schema.String,
	provider: Schema.String,
	name: Schema.optionalKey(Schema.String),
	contextWindow: maybe(Schema.Number),

	/** What a message for the model can hold. */
	input: Schema.optionalKey(Schema.Array(openEnumeration(["text", "image"]))),

	/** Whether the model reasons, so that it has thinking levels beyond `off`. */
	reasoning: Schema.optionalKey(Schema.Boolean),

	/** What Pi sends the provider for each thinking level. Null hides the level. */
	thinkingLevelMap: Schema.optionalKey(Schema.Record(Schema.String, Schema.NullOr(Schema.String))),
});

export type Model = typeof Model.Type;

/** A block of a message, or of what a tool wrote. */
const Block = openUnion("type", {
	text: { text: Schema.String },
	thinking: { thinking: Schema.String },
});

export type Block = typeof Block.Type;

const Usage = Schema.Struct({
	totalTokens: Schema.optionalKey(Schema.Number),
	cost: maybe(Schema.Struct({ total: Schema.optionalKey(Schema.Number) })),
});

export type Usage = typeof Usage.Type;

/** A message of the conversation. */
const ConversationMessage = Schema.Struct({
	role: Schema.String,
	content: Schema.optionalKey(Schema.Union([Schema.String, Schema.Array(Block)])),
	stopReason: maybe(Schema.String),
	errorMessage: maybe(Schema.String),

	/** Milliseconds since the Unix epoch. Pi gives messages no identifier, and this one names a message of its session. */
	timestamp: Schema.optionalKey(Schema.Number),

	usage: maybe(Usage),
});

export type ConversationMessage = typeof ConversationMessage.Type;

/** The arguments of a tool call, which depend on the tool. */
const ToolArguments = Schema.Json;

export type ToolArguments = typeof ToolArguments.Type;

/** The change of an assistant message that streams. */
const StreamEvent = openUnion("type", {
	text_delta: { delta: Schema.String },
	thinking_delta: { delta: Schema.String },

	/** The model started a tool call. Its arguments still stream. */
	toolcall_start: { id: Schema.String, toolName: Schema.String },

	toolcall_end: {
		toolCall: Schema.Struct({
			id: Schema.String,
			name: Schema.String,
			arguments: Schema.optionalKey(ToolArguments),
		}),
	},
});

export type StreamEvent = typeof StreamEvent.Type;

const ToolResult = Schema.Struct({ content: Schema.optionalKey(Schema.Array(Block)) });

export type ToolResult = typeof ToolResult.Type;

const toolExecution = {
	toolCallId: Schema.String,
	toolName: Schema.String,
	args: Schema.optionalKey(ToolArguments),
};

/**
 * A message of Pi in its RPC mode, as far as the driver reads it. The documentation of Pi has the whole protocol, in
 * `rpc.md`, `rpc-commands.md`, `rpc-extension-ui.md` and `json.md`.
 */
export const PiMessage = openUnion("type", {
	/** The answer to a command. The data depends on the command. */
	response: {
		command: Schema.String,
		success: Schema.Boolean,
		error: maybe(Schema.String),
		data: Schema.optionalKey(Schema.Json),
	},

	/** One run of the agent ended. Pi can start another one to retry. */
	agent_end: { willRetry: Schema.optionalKey(Schema.Boolean) },

	/** Pi has nothing more to do for the prompt. */
	agent_settled: { aborted: Schema.optionalKey(Schema.Boolean) },

	message_start: { message: ConversationMessage },
	message_update: { assistantMessageEvent: StreamEvent },
	message_end: { message: ConversationMessage },

	tool_execution_start: toolExecution,
	tool_execution_update: { ...toolExecution, partialResult: maybe(ToolResult) },
	tool_execution_end: { ...toolExecution, result: maybe(ToolResult), isError: Schema.optionalKey(Schema.Boolean) },

	session_info_changed: { name: maybe(Schema.String) },
	thinking_level_changed: { level: Schema.String },

	/** An extension asks for something. The methods of a dialog are `select`, `confirm`, `input` and `editor`. */
	extension_ui_request: {
		id: Schema.String,
		method: Schema.String,
		title: maybe(Schema.String),
		options: Schema.optionalKey(Schema.Array(Schema.String)),

		/** The text under the title of a `confirm`. */
		message: maybe(Schema.String),

		placeholder: maybe(Schema.String),

		/** The text that an `editor` starts with. */
		prefill: maybe(Schema.String),
	},
});

export type PiMessage = typeof PiMessage.Type;

/** The messages of the kinds `Kind`. */
export type MessageOf<Kind extends PiMessage["type"]> = Extract<PiMessage, { readonly type: Kind }>;

/** The data of the answer to `get_state`. */
export const State = Schema.Struct({
	model: maybe(Model),
	thinkingLevel: maybe(Schema.String),
	sessionId: maybe(Schema.String),
	sessionName: maybe(Schema.String),
});

/** The data of the answer to `get_available_models`. */
export const AvailableModels = Schema.Struct({ models: Schema.Array(Model) });

/** The data of the answer to `get_available_thinking_levels`. */
export const AvailableThinkingLevels = Schema.Struct({ levels: Schema.Array(Schema.String) });

/** The data of the answer to `get_commands`. */
export const AvailableCommands = Schema.Struct({
	commands: Schema.Array(Schema.Struct({ name: Schema.String, description: maybe(Schema.String) })),
});

/** The data of the answer to `prompt`. */
export const PromptOutcome = Schema.Struct({ disposition: maybe(Schema.String) });
