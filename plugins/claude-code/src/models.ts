import type { Model } from "./messages.ts";
import type { AgentModel, ConfigurationOptionChoice } from "@jade/plugin-sdk/contract";

import { choiceOf, commonImages } from "@jade/plugin-sdk/contract";

/** The value of the model that Claude Code starts on without `--model`. */
export const defaultModel = "default";

/**
 * A model as the person picks it.
 *
 * Claude Code says nothing about images when it lists its models, so they are what the documentation of Claude says of
 * all of them (https://platform.claude.com/docs/en/build-with-claude/vision). A model of another provider can take none.
 * Claude Code then answers without the images. It makes large ones smaller before it sends them.
 */
export function modelChoice({ value, displayName, description }: Model): ConfigurationOptionChoice {
	return { value, name: displayName ?? value, description: description ?? undefined, images: commonImages };
}

/** A model as the list of agents shows it. It starts on `effort` when it has that level. */
export function agentModel(model: Model, effort: string | undefined): AgentModel {
	const efforts = (model.supportedEffortLevels ?? []).map(choiceOf);

	return { ...modelChoice(model), efforts, defaultEffort: efforts.find(({ value }) => value === effort)?.value };
}
