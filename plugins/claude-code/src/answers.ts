import type { ControlAnswer, Model } from "./messages.ts";

import { Option, Schema } from "effect";

import { InitializeAnswer, PermissionModeAnswer, SettingsAnswer } from "./messages.ts";

type Response = ControlAnswer["response"];

/** The models in the answer to `initialize`, in the order of Claude Code. */
export function modelsIn(response: Response): ReadonlyArray<Model> {
	return Option.match(Schema.decodeUnknownOption(InitializeAnswer)(response), {
		onNone: () => [],
		onSome: ({ models }) => models,
	});
}

/** The permission mode in the answer to `initialize`, which is the one that Claude Code started in. */
export function permissionModeIn(response: Response): string | undefined {
	return Option.getOrUndefined(Schema.decodeUnknownOption(PermissionModeAnswer)(response))?.current_permission_mode;
}

/**
 * The effort in the answer to `get_settings`: the one of `--effort`, the one that the person set in Claude Code, or its
 * own. The rest of the answer holds the variables and the tokens of the person, and goes no further than here.
 */
export function effortIn(response: Response): string | undefined {
	return Option.getOrUndefined(Schema.decodeUnknownOption(SettingsAnswer)(response))?.applied.effort ?? undefined;
}
