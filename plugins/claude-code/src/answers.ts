import type { ControlAnswer } from "./messages.ts";

import { Option, Schema } from "effect";

import { InitializeAnswer, SettingsAnswer } from "./messages.ts";

type Response = ControlAnswer["response"];

const readInitialize = Schema.decodeUnknownOption(InitializeAnswer);
const readSettings = Schema.decodeUnknownOption(SettingsAnswer);

/** What the answer to `initialize` says. */
export function initialized(response: Response) {
	const answer = Option.getOrUndefined(readInitialize(response));

	return { models: answer?.models ?? [], permissionMode: answer?.current_permission_mode };
}

/**
 * The effort in the answer to `get_settings`: the one of `--effort`, the one that the person set in Claude Code, or its
 * own. The rest of the answer holds the variables and the tokens of the person, and goes no further than here.
 */
export function effortIn(response: Response): string | undefined {
	return Option.getOrUndefined(readSettings(response))?.applied.effort ?? undefined;
}
