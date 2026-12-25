import type { PromptContent } from "@jade/plugin-sdk/contract";
import type { JsonValue } from "@jade/plugin-sdk/server";

/** What the driver can ask of Claude Code. */
export type ControlRequest = { readonly subtype: string; readonly [member: string]: JsonValue };

/** Asks for the models and the permission mode. */
export const initialize: ControlRequest = { subtype: "initialize" };

/** Asks for the settings that apply to the session, which hold its effort. */
export const getSettings: ControlRequest = { subtype: "get_settings" };

/**
 * Asks what fills the context. With `summary`, Claude Code answers from the usage of its last request and from estimates of
 * its own. It would send requests of its own to count each part otherwise, which take time and can cost money with
 * another provider (https://code.claude.com/docs/en/agent-sdk/typescript#sdkcontrolgetcontextusageresponse).
 *
 * The request is there since 2.1.86 and `summary` since 2.1.257. An older version answers with an error.
 */
export const getContextUsage: ControlRequest = { subtype: "get_context_usage", detail: "summary" };

/** Interrupts the turn that runs. */
export const interrupt: ControlRequest = { subtype: "interrupt" };

export function setModel(model: string): ControlRequest {
	return { subtype: "set_model", model };
}

export function setPermissionMode(mode: string): ControlRequest {
	return { subtype: "set_permission_mode", mode };
}

/** Changes the effort of the session, as `--effort` sets it at the start. */
export function setEffort(effort: string): ControlRequest {
	return { subtype: "apply_flag_settings", settings: { effortLevel: effort } };
}

/** The identifier of the request for the settings. It has no number, so the other requests count without it. */
export const settingsRequest = "jade-settings";

/** The identifier of the request for the context, which has no number either. */
export const contextRequest = "jade-context";

/** The identifier of the request with a number. */
export function numberedRequest(number: number): string {
	return `jade-${number}`;
}

/** The message of a request. Claude Code repeats the identifier in its answer. */
export function controlRequest(identifier: string, request: ControlRequest): JsonValue {
	return { type: "control_request", request_id: identifier, request };
}

/** The message of a prompt, with a block for each text and each image, in the order of the person. */
export function userMessage(prompt: ReadonlyArray<PromptContent>): JsonValue {
	return { type: "user", message: { role: "user", content: prompt.flatMap(blocksOf) } };
}

/** A block of a prompt as the Messages API of Claude has it. A kind that the plugin does not know is left out. */
function blocksOf(block: PromptContent): JsonValue[] {
	switch (block.type) {
		case "text":
			return [{ type: "text", text: block.text }];
		case "image":
			return [{ type: "image", source: { type: "base64", media_type: block.mediaType, data: block.data } }];
		case "unrecognized":
			return [];
	}
}

/** The message that lets a tool run with `input`. */
export function allow(request: string, input: JsonValue): JsonValue {
	return answer(request, { behavior: "allow", updatedInput: input });
}

/** The message that refuses a tool. Claude Code gives the reason to the model. */
export function deny(request: string, reason: string): JsonValue {
	return answer(request, { behavior: "deny", message: reason });
}

function answer(request: string, response: JsonValue): JsonValue {
	return { type: "control_response", response: { subtype: "success", request_id: request, response } };
}
