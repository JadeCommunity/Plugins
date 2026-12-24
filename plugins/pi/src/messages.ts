import { openUnion } from "@jade/plugin-sdk/contract";
import { Schema } from "effect";

/** A model that Pi can use. */
export const Model = Schema.Struct({
	id: Schema.String,
	provider: Schema.String,
	name: Schema.optionalKey(Schema.String),
	contextWindow: Schema.optionalKey(Schema.Number),

	/** Whether the model reasons, so that it has thinking levels beyond `off`. */
	reasoning: Schema.optionalKey(Schema.Boolean),

	/** What Pi sends the provider for each thinking level. Null hides the level. */
	thinkingLevelMap: Schema.optionalKey(Schema.Record(Schema.String, Schema.NullOr(Schema.String))),
});

export type Model = typeof Model.Type;

const Block = openUnion("type", {
	text: { text: Schema.String },
	thinking: { thinking: Schema.String },
});

export type Block = typeof Block.Type;

const Usage = Schema.Struct({
	totalTokens: Schema.Number,
	cost: Schema.optionalKey(Schema.Struct({ total: Schema.Number })),
});

const ConversationMessage = Schema.Struct({
	role: Schema.String,
	content: Schema.optionalKey(Schema.Union([Schema.String, Schema.Array(Block)])),
	stopReason: Schema.optionalKey(Schema.String),

	/** Milliseconds since the Unix epoch. Pi gives messages no identifier, and this one names a message of its session. */
	timestamp: Schema.Number,

	usage: Schema.optionalKey(Usage),
});

export type ConversationMessage = typeof ConversationMessage.Type;

/** The arguments of a tool, which depend on the tool. */
const ToolArguments = Schema.Record(Schema.String, Schema.Json);

export type ToolArguments = typeof ToolArguments.Type;

const StreamEvent = openUnion("type", {
	text_delta: { delta: Schema.String },
	thinking_delta: { delta: Schema.String },
	toolcall_start: { id: Schema.String, toolName: Schema.String },
	toolcall_end: { toolCall: Schema.Struct({ id: Schema.String, name: Schema.String, arguments: ToolArguments }) },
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
 * `rpc.md`, `rpc-commands.md` and `json.md`.
 */
export const PiMessage = openUnion("type", {
	/** The answer to a command. The data depends on the command. */
	response: {
		command: Schema.String,
		success: Schema.Boolean,
		data: Schema.optionalKey(Schema.Json),
	},

	message_start: { message: ConversationMessage },
	message_update: { assistantMessageEvent: StreamEvent },
	message_end: { message: ConversationMessage },
	tool_execution_start: toolExecution,
	tool_execution_update: { ...toolExecution, partialResult: Schema.optionalKey(ToolResult) },
	tool_execution_end: {
		...toolExecution,
		result: Schema.optionalKey(ToolResult),
		isError: Schema.optionalKey(Schema.Boolean),
	},

	/** Pi has nothing more to do for the prompt. */
	agent_settled: { aborted: Schema.optionalKey(Schema.Boolean) },
});

export type PiMessage = typeof PiMessage.Type;

/** The messages of the kinds `Kind`. */
export type MessageOf<Kind extends PiMessage["type"]> = Extract<PiMessage, { readonly type: Kind }>;

/** The data of the answer to `get_state`. */
export const State = Schema.Struct({
	model: Schema.optionalKey(Schema.NullOr(Model)),
	thinkingLevel: Schema.optionalKey(Schema.String),
	sessionId: Schema.optionalKey(Schema.String),
	sessionName: Schema.optionalKey(Schema.String),
});

/** The data of the answer to `get_available_models`. */
export const AvailableModels = Schema.Struct({ models: Schema.Array(Model) });

/** The data of the answer to `get_available_thinking_levels`. */
export const AvailableThinkingLevels = Schema.Struct({ levels: Schema.Array(Schema.String) });

/** The data of the answer to `get_commands`. */
export const AvailableCommands = Schema.Struct({
	commands: Schema.Array(Schema.Struct({ name: Schema.String, description: Schema.optionalKey(Schema.String) })),
});
