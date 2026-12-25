import type { SessionStart, SettingValues } from "@jade/plugin-sdk/server";

import { argumentOf } from "@jade/plugin-sdk/server";

import { splitValue } from "../models.ts";

/** The arguments that start Pi for a session. A resumed session is one that Pi finds in its own files. */
export function startArguments({ agentSession, model }: SessionStart<SettingValues>): string[] {
	const parts = model && splitValue(model.model);

	return [
		"--mode",
		"rpc",
		...argumentOf("--session", agentSession),
		...argumentOf("--provider", parts?.provider),
		...argumentOf("--model", parts?.id ?? model?.model),
		...argumentOf("--thinking", model?.effort),
	];
}
