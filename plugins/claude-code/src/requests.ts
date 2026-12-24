import type { PromptContent } from "@jade/plugin-sdk/contract";
import type { JsonValue } from "@jade/plugin-sdk/server";

/** What the driver can ask of Claude Code. */
export type ControlRequest = { readonly subtype: string; readonly [member: string]: JsonValue };

/** Asks for the models and the permission mode. */
export const initialize: ControlRequest = { subtype: "initialize" };

/** Asks for the settings that apply to the session, which hold its effort. */
export const getSettings: ControlRequest = { subtype: "get_settings" };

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

/** The identifier of the request with a number. */
export function numberedRequest(number: number): string {
	return `jade-${number}`;
}

/** The message of a request. Claude Code repeats the identifier in its answer. */
export function controlRequest(identifier: string, request: ControlRequest): JsonValue {
	return { type: "control_request", request_id: identifier, request };
}

/** The message of a prompt, with a block for each piece of text. */
export function userMessage(prompt: ReadonlyArray<PromptContent>): JsonValue {
	const content = prompt.flatMap((block) => (block.type === "text" ? [{ type: "text", text: block.text }] : []));

	return { type: "user", message: { role: "user", content } };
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
