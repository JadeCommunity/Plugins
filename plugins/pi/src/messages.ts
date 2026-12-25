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
});

export type Model = typeof Model.Type;

/** A block of a message, or of what a tool wrote. */
const Block = openUnion("type", {
	text: { text: Schema.String },
	thinking: { thinking: Schema.String },
	image: {},
	toolCall: { name: Schema.String, arguments: Schema.optionalKey(Schema.Unknown) },
});

export type Block = typeof Block.Type;

const Usage = Schema.Struct({
	/** Every token of the request and of the answer. */
	totalTokens: Schema.optionalKey(Schema.Number),

	/** The tokens of the answer, with its thoughts. */
	output: Schema.optionalKey(Schema.Number),

	/** The tokens of the thoughts, when the provider counts them. */
	reasoning: maybe(Schema.Number),

	cost: maybe(Schema.Struct({ total: Schema.optionalKey(Schema.Number) })),
});

export type Usage = typeof Usage.Type;

/** What the model reads of a tool. */
const ToolDeclaration = Schema.Struct({
	name: Schema.String,
	description: Schema.optionalKey(Schema.String),
	parameters: Schema.optionalKey(Schema.Unknown),
});

export type ToolDeclaration = typeof ToolDeclaration.Type;

/**
 * A message of the conversation. The role says who wrote it, and which members it has. An extension can add roles
 * (`message-types.md` of Pi).
 */
const ConversationMessage = Schema.Struct({
	role: Schema.String,
	content: Schema.optionalKey(Schema.Union([Schema.String, Schema.Array(Block)])),
	stopReason: maybe(Schema.String),
	errorMessage: maybe(Schema.String),

	/** Milliseconds since the Unix epoch. Pi gives messages no identifier, and this one names a message of its session. */
	timestamp: Schema.optionalKey(Schema.Number),

	/** The model that wrote the message, for the role `assistant`. */
	model: maybe(Schema.String),

	usage: maybe(Usage),

	/** The parts of the prompt that a message of the role `system` adds or changes, by their names. Null removes one. */
	sections: Schema.optionalKey(Schema.Record(Schema.String, Schema.NullOr(Schema.String))),

	/** The tools that a message of the role `system` adds. */
	toolsAdded: Schema.optionalKey(Schema.Array(ToolDeclaration)),

	/** What stands for the messages that Pi left out, for the roles `compactionSummary` and `branchSummary`. */
	summary: maybe(Schema.String),

	/** The command of the person and what it wrote, for the role `bashExecution`. */
	command: maybe(Schema.String),
	output: maybe(Schema.String),
	excludeFromContext: maybe(Schema.Boolean),
});

export type ConversationMessage = typeof ConversationMessage.Type;

/** The arguments of a tool call, which depend on the tool. */
const ToolArguments = Schema.Json;

export type ToolArguments = typeof ToolArguments.Type;

/** The change of an assistant message that streams. */
const StreamEvent = openUnion("type", {
	text_delta: { delta: Schema.String },

	/** The model started to think. The text can come much later. */
	thinking_start: {},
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

	/** The call that this one runs in, such as a script of `codemode`. */
	parentToolCallId: maybe(Schema.String),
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
		data: Schema.optionalKey(Schema.Unknown),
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

	/** Pi put a summary in the place of the older messages, or failed to and gives no result. */
	compaction_end: {
		result: maybe(
			Schema.Struct({
				/** How many tokens the context holds now, estimated by Pi from the lengths. */
				estimatedTokensAfter: maybe(Schema.Number),

				/** What the summary cost. */
				usage: maybe(Usage),
			}),
		),
	},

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

/** The data of the answer to `get_messages`: what the context holds. */
export const ContextMessages = Schema.Struct({ messages: Schema.Array(ConversationMessage) });

/** The data of the answer to `get_session_stats`. */
export const SessionStatistics = Schema.Struct({ cost: maybe(Schema.Number) });

/** The data of the answer to `prompt`. */
export const PromptOutcome = Schema.Struct({ disposition: maybe(Schema.String) });
