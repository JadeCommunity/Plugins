import type { Model } from "./messages.ts";
import type { AgentModel, ConfigurationOptionChoice } from "@jade/plugin-sdk/contract";

import { choiceOf, commonImages } from "@jade/plugin-sdk/contract";

/** A model as the list of agents shows it, with its thinking levels and the one that a new session starts on. */
export function agentModel(model: Model, levels: ReadonlyArray<string> = [], start?: string): AgentModel {
	// A model with one level offers no choice, as in the options of a session.
	if (levels.length < 2) return modelChoice(model);

	return { ...modelChoice(model), efforts: levels.map(choiceOf), defaultEffort: start };
}

export function modelChoice(model: Model): ConfigurationOptionChoice {
	return {
		value: valueOf(model),
		name: model.name || model.id,
		description: model.provider,
		// Pi makes a large image smaller, and leaves an image out for a model that takes only text.
		images: model.input?.includes("image") ? commonImages : undefined,
	};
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
