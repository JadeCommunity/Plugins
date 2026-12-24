import type { Model } from "./messages.ts";
import type { AgentModel, ConfigurationOptionChoice } from "@jade/plugin-sdk/contract";

import { imageSupport } from "./images.ts";

/** The value of the model that Claude Code starts on without `--model`. */
export const defaultModel = "default";

export function modelChoice({ value, displayName, description }: Model): ConfigurationOptionChoice {
	return { value, name: displayName ?? value, description: description ?? undefined, images: imageSupport };
}

export function effortChoice(level: string): ConfigurationOptionChoice {
	return { value: level, name: `${level.charAt(0).toUpperCase()}${level.slice(1)}` };
}

/** A model as the list of agents shows it. It starts on `effort` when it has that level. */
export function agentModel(model: Model, effort: string | undefined): AgentModel {
	const efforts = (model.supportedEffortLevels ?? []).map(effortChoice);

	return { ...modelChoice(model), efforts, defaultEffort: efforts.find(({ value }) => value === effort)?.value };
}
