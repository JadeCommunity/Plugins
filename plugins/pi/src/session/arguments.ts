import type { SessionStart, SettingValues } from "@jade/plugin-sdk/server";

import { splitValue } from "../models.ts";

/** The arguments that start Pi for a session. A resumed session is one that Pi finds in its own files. */
export function startArguments({ agentSession, model }: SessionStart<SettingValues>): string[] {
	const parameters = ["--mode", "rpc"];

	if (agentSession !== undefined) parameters.push("--session", agentSession);

	if (model === undefined) return parameters;

	const parts = splitValue(model.model);

	if (parts === undefined) parameters.push("--model", model.model);

	if (parts !== undefined) parameters.push("--provider", parts.provider, "--model", parts.id);

	if (model.effort !== undefined) parameters.push("--thinking", model.effort);

	return parameters;
}
