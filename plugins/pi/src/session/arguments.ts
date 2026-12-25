import type { SessionStart, SettingValues } from "@jade/plugin-sdk/server";

import { argumentOf } from "@jade/plugin-sdk/server";

import { splitValue } from "../models.ts";

/**
 * The arguments that start Pi for a session.
 *
 * Pi writes the file of a session with its first message. `--session-id` resumes the session that has a file, and starts
 * one that has none under the same identifier. `--session` would end Pi for a session that never got a prompt (T-0161).
 */
export function startArguments({ agentSession, model }: SessionStart<SettingValues>): string[] {
	const parts = model && splitValue(model.model);

	return [
		"--mode",
		"rpc",
		...argumentOf("--session-id", agentSession),
		...argumentOf("--provider", parts?.provider),
		...argumentOf("--model", parts?.id ?? model?.model),
		...argumentOf("--thinking", model?.effort),
	];
}
