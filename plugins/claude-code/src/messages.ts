import { openUnion } from "@jade/plugin-sdk/contract";
import { Schema } from "effect";

/** A member that Claude Code leaves out, or writes as null, when it has nothing to say. */
function maybe<Value extends Schema.Constraint>(value: Value) {
	return Schema.optionalKey(Schema.NullOr(value));
}

/** The input of a tool, which depends on the tool. */
const ToolInput = Schema.Json;

export type ToolInput = typeof ToolInput.Type;

/** The tokens of one request to the model. */
const RequestUsage = Schema.Struct({
	input_tokens: maybe(Schema.Natural),
	cache_creation_input_tokens: maybe(Schema.Natural),
	cache_read_input_tokens: maybe(Schema.Natural),
	output_tokens: maybe(Schema.Natural),
});

export type RequestUsage = typeof RequestUsage.Type;

/** A block of a message of the model. */
const Block = openUnion("type", {
	text: { text: Schema.String },
	thinking: { thinking: Schema.optionalKey(Schema.String) },
	tool_use: { id: Schema.String, name: Schema.String, input: Schema.optionalKey(ToolInput) },
});

/** What a piece adds to a message. */
const Delta = openUnion("type", {
	text_delta: { text: Schema.String },
	thinking_delta: { thinking: Schema.optionalKey(Schema.String) },
});

const StreamEvent = openUnion("type", {
	message_start: { message: Schema.Struct({ id: maybe(Schema.String) }) },

	/** A block starts, such as a thought. Its text can come much later. */
	content_block_start: { content_block: Schema.Struct({ type: Schema.String }) },
	content_block_delta: { delta: Delta },
});

const ControlRequest = openUnion("subtype", {
	/** Claude Code asks whether it may use a tool. */
	can_use_tool: {
		tool_name: Schema.String,
		input: Schema.optionalKey(ToolInput),
		tool_use_id: maybe(Schema.String),
	},
});

/**
 * The answer to a request of the driver. What `response` holds depends on the request. The one to `get_settings` holds the
 * variables and the tokens of the person, so nothing may log it or publish it.
 */
const ControlAnswer = Schema.Struct({
	subtype: Schema.String,
	request_id: Schema.String,
	response: Schema.optionalKey(Schema.Json),
});

export type ControlAnswer = typeof ControlAnswer.Type;

/** The tool call of the subagent that wrote the message, and nothing for a message of the session itself. */
const subagent = { parent_tool_use_id: maybe(Schema.String) };

/** A message that Claude Code writes in stream-json, as far as the driver reads it. */
export const ClaudeMessage = openUnion("type", {
	/** Something about the session itself: its start, its status or its title. */
	system: {
		subtype: Schema.String,
		session_id: maybe(Schema.String),
		model: maybe(Schema.String),
		permissionMode: maybe(Schema.String),
		title: maybe(Schema.String),
	},

	/** A whole block of a message of the model. It comes after the pieces that streamed. */
	assistant: {
		...subagent,
		message: Schema.Struct({
			id: maybe(Schema.String),
			content: Schema.optionalKey(Schema.Array(Block)),
			usage: maybe(RequestUsage),
		}),
		error: maybe(Schema.String),
	},

	/** What the model gets from the side of the person: a text, or a list with the results of tools. */
	user: {
		...subagent,
		message: Schema.Struct({ content: Schema.optionalKey(Schema.Json) }),
	},

	/** A piece of a message of the model. */
	stream_event: { ...subagent, event: StreamEvent },

	/** The end of a turn. */
	result: {
		subtype: maybe(Schema.String),
		is_error: Schema.optionalKey(Schema.Boolean),
		stop_reason: maybe(Schema.String),
		terminal_reason: maybe(Schema.String),
		total_cost_usd: maybe(Schema.Number),
		modelUsage: Schema.optionalKey(
			Schema.Record(Schema.String, Schema.Struct({ contextWindow: maybe(Schema.Natural) })),
		),
	},

	control_request: { request_id: Schema.String, request: ControlRequest },
	control_response: { response: ControlAnswer },
});

export type ClaudeMessage = typeof ClaudeMessage.Type;

/** The messages of the kind `Kind`. */
export type MessageOf<Kind extends ClaudeMessage["type"]> = Extract<ClaudeMessage, { readonly type: Kind }>;

/** A request for the permission to use a tool. */
export type ToolRequest = Extract<typeof ControlRequest.Type, { readonly subtype: "can_use_tool" }>;

/**
 * The result of a tool call, in the content of a `user` message. The driver reads each one alone, so that a tool call
 * ends also when a later version changes another block.
 */
export const ToolResult = Schema.Struct({
	type: Schema.Literal("tool_result"),
	tool_use_id: Schema.String,

	/** A text, or a list of blocks. */
	content: Schema.optionalKey(Schema.Json),

	is_error: Schema.optionalKey(Schema.Json),
});

export type ToolResult = typeof ToolResult.Type;

/** A model that Claude Code offers. */
export const Model = Schema.Struct({
	value: Schema.String,
	displayName: maybe(Schema.String),
	description: maybe(Schema.String),

	/** The full name of the model that `value` stands for. The `init` message names the model of the session with it. */
	resolvedModel: maybe(Schema.String),

	supportedEffortLevels: Schema.optionalKey(Schema.Array(Schema.String)),
});

export type Model = typeof Model.Type;

/** The models in the answer to `initialize`. */
export const InitializeAnswer = Schema.Struct({ models: Schema.Array(Model) });

/** The permission mode in the answer to `initialize`. */
export const PermissionModeAnswer = Schema.Struct({ current_permission_mode: Schema.String });

/** What the context holds, in the answer to `get_context_usage`. */
export const ContextAnswer = Schema.Struct({
	/** The tokens in use. */
	totalTokens: Schema.Natural,

	/** The rows of `/context`. The kind `used` is what takes tokens, and the others are free or stay outside. */
	categories: Schema.Array(
		Schema.Struct({ id: maybe(Schema.String), name: Schema.String, tokens: Schema.Number, kind: maybe(Schema.String) }),
	),

	/** What the tokens of the messages are. */
	messageBreakdown: maybe(
		Schema.Struct({
			toolCallTokens: Schema.Number,
			toolResultTokens: Schema.Number,
			attachmentTokens: maybe(Schema.Number),
			assistantMessageTokens: maybe(Schema.Number),
			userMessageTokens: maybe(Schema.Number),
			redirectedContextTokens: maybe(Schema.Number),
			unattributedTokens: maybe(Schema.Number),
		}),
	),
});

export type ContextAnswer = typeof ContextAnswer.Type;

/** The settings that apply, in the answer to `get_settings`. */
export const SettingsAnswer = Schema.Struct({ applied: Schema.Struct({ effort: maybe(Schema.String) }) });
