import type { Model } from "./messages.ts";
import type { AgentModel, ConfigurationOptionChoice } from "@jade/plugin-sdk/contract";

import { imagesOf } from "./images.ts";

/** Every thinking level of Pi, in its order. */
const thinkingLevels = ["off", "minimal", "low", "medium", "high", "xhigh", "max"];

/** The levels that a model has only when its map gives them a value. */
const levelsWithValue = new Set(["xhigh", "max"]);

/** A model as the list of agents shows it. Its default effort is the default level of the person, when it has that. */
export function agentModel(model: Model, defaultLevel: string | undefined): AgentModel {
	const levels = levelsOf(model);

	// A model with one level offers no choice, as in the options of a session.
	if (levels.length < 2) return modelChoice(model);

	const efforts = levels.map(levelChoice);
	const defaultEffort = efforts.find((effort) => effort.value === defaultLevel)?.value;

	return { ...modelChoice(model), efforts, defaultEffort };
}

export function modelChoice(model: Model): ConfigurationOptionChoice {
	return {
		value: valueOf(model),
		name: model.name || model.id,
		description: model.provider,
		images: imagesOf(model),
	};
}

export function levelChoice(level: string): ConfigurationOptionChoice {
	return { value: level, name: `${level.charAt(0).toUpperCase()}${level.slice(1)}` };
}

/** The value of a model in the options of a session: its provider and its identifier. */
export function valueOf(model: Pick<Model, "id" | "provider">): string {
	return `${model.provider}/${model.id}`;
}

/** The provider and the identifier in a value. The identifier can hold slashes, and the provider cannot. */
export function splitValue(value: string): Pick<Model, "id" | "provider"> | undefined {
	const slash = value.indexOf("/");

	if (slash === -1) return undefined;

	return { provider: value.slice(0, slash), id: value.slice(slash + 1) };
}

/** The thinking levels that Pi offers for a model, worked out as `getSupportedThinkingLevels` of Pi 1.8.0 does. */
function levelsOf(model: Model): string[] {
	if (model.reasoning !== true) return ["off"];

	return thinkingLevels.filter((level) => {
		const value = model.thinkingLevelMap?.[level];

		return value === undefined ? !levelsWithValue.has(level) : value !== null;
	});
}
