import type { SessionStart, SettingValues } from "@jade/plugin-sdk/server";

import { defaultModel } from "../models.ts";

/** What makes Claude Code speak stream-json, stream the pieces of a message, and ask the client for every permission. */
const sessionArguments = [
	"--print",
	"--output-format",
	"stream-json",
	"--input-format",
	"stream-json",
	"--verbose",
	"--include-partial-messages",
	"--permission-prompt-tool",
	"stdio",
];

/**
 * With `--print`, Claude Code has `TaskCreate` and `TaskUpdate`, which keep its plan, only when this variable is set.
 * `--tools` would turn them on too, but it lists every tool that Claude Code may use.
 */
const environment = { CLAUDE_CODE_ENABLE_TODO_TOOLS: "1" };

/**
 * How the host runs Claude Code for a session.
 *
 * The permission mode is an argument and no request, so it holds before Claude Code reads the first prompt. A version
 * without that mode does not start. It would answer a request with an error, and run the prompt in another mode.
 */
export function launchOf({ agentSession, model, mode }: SessionStart<SettingValues>) {
	const parameters = [
		...sessionArguments,
		...option("--resume", agentSession),
		...option("--model", model?.model === defaultModel ? undefined : model?.model),
		...option("--effort", model?.effort),
		// The settings of the person can name another default, so the mode `default` goes too.
		...option("--permission-mode", mode),
	];

	return { arguments: parameters, environment };
}

function option(name: string, value: string | undefined): string[] {
	return value === undefined ? [] : [name, value];
}
