import type { Model } from "./messages.ts";
import type { AgentModel, ConfigurationOption, ConfigurationOptionChoice } from "@jade/plugin-sdk/contract";

/** What Pi said about the model and the thinking level of a session. */
export type Configuration = {
	readonly model?: Model | undefined;
	readonly models: ReadonlyArray<Model>;
	readonly levels: ReadonlyArray<string>;
	readonly thinkingLevel?: string | undefined;
};

/** Every thinking level of Pi, in its order. */
const thinkingLevels = ["off", "minimal", "low", "medium", "high", "xhigh", "max"];

/** The levels that a model has only when its map gives them a value. */
const levelsWithValue = new Set(["xhigh", "max"]);

/** The options of a session. There are none until Pi told the driver the model and the models that it can use. */
export function configurationOptions(configuration: Configuration): ReadonlyArray<ConfigurationOption> {
	const { model, models, levels, thinkingLevel } = configuration;

	if (model === undefined || models.length === 0) return [];

	const currentValue = choiceValue(model);
	const choices = models.map(modelChoice);

	// Pi can run a model that its list does not hold, such as one that a session file names.
	if (!choices.some((choice) => choice.value === currentValue)) choices.unshift(modelChoice(model));

	const modelOption: ConfigurationOption = {
		identifier: "model",
		name: "Model",
		category: "model",
		control: { type: "select", currentValue, choices },
	};

	if (thinkingLevel === undefined || levels.length < 2) return [modelOption];

	const levelOption: ConfigurationOption = {
		identifier: "thinkingLevel",
		name: "Thinking level",
		category: "thinkingLevel",
		control: { type: "select", currentValue: thinkingLevel, choices: levels.map(levelChoice) },
	};

	return [modelOption, levelOption];
}

/** A model as the list of agents shows it. Its default effort is the default level of the person, when it has that. */
export function agentModel(model: Model, defaultLevel: string | undefined): AgentModel {
	const levels = levelsOf(model);
	const efforts = levels.length > 1 ? levels.map(levelChoice) : [];
	const defaultEffort = efforts.find((effort) => effort.value === defaultLevel)?.value;

	return { ...modelChoice(model), efforts, defaultEffort };
}

/** The thinking levels that Pi offers for a model, worked out as `getSupportedThinkingLevels` of Pi 1.8.0 does. */
function levelsOf(model: Model): string[] {
	if (model.reasoning !== true) return ["off"];

	return thinkingLevels.filter((level) => {
		const value = model.thinkingLevelMap?.[level];

		return value === undefined ? !levelsWithValue.has(level) : value !== null;
	});
}

/** The provider and the identifier. An identifier can hold slashes, and a provider cannot. */
function choiceValue(model: Model): string {
	return `${model.provider}/${model.id}`;
}

function modelChoice(model: Model): ConfigurationOptionChoice {
	return { value: choiceValue(model), name: model.name || model.id, description: model.provider };
}

function levelChoice(level: string): ConfigurationOptionChoice {
	return { value: level, name: `${level.charAt(0).toUpperCase()}${level.slice(1)}` };
}
