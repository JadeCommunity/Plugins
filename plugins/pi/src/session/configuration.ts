import type { Model } from "../messages.ts";
import type { ConfigurationOption, ConfigurationOptionChoice } from "@jade/plugin-sdk/contract";

import { Session } from "@jade/plugin-sdk/server";
import { Effect, Ref } from "effect";

import { levelChoice, modelChoice, splitValue, valueOf } from "../models.ts";

/** The model and the thinking level of a session. */
export type Configuration = Effect.Success<typeof makeConfiguration>;

/** What Pi said about them. */
type Known = {
	readonly model?: Model | undefined;
	readonly models: ReadonlyArray<Model>;
	readonly levels: ReadonlyArray<string>;
	readonly thinkingLevel?: string | undefined;
};

/** The identifiers of the configuration options. */
export const modelOption = "model";

export const thinkingLevelOption = "thinkingLevel";

/** Makes the configuration of a session, which starts with nothing known. */
export const makeConfiguration = Effect.gen(function* () {
	const session = yield* Session;
	const known = yield* Ref.make<Known>({ models: [], levels: [] });

	return {
		/** Takes the model that Pi changed to. Its thinking levels come with another answer, and the options with them. */
		setModel: (model: Model) => Ref.update(known, (last) => ({ ...last, model })),

		/** Takes what Pi said, and publishes the options once the driver knows enough to make them. */
		update: Effect.fnUntraced(function* (change: Partial<Known>) {
			const configurationOptions = optionsOf(yield* Ref.updateAndGet(known, (last) => ({ ...last, ...change })));

			if (configurationOptions.length > 0)
				yield* session.publish({ kind: "session/configurationOptions", configurationOptions });
		}),

		/** The tokens that the context of the current model holds at most. */
		contextWindow: Effect.map(Ref.get(known), ({ model }) => model?.contextWindow ?? undefined),

		/** The model that a value of the option names. Pi can know one that its list does not hold. */
		findModel: (value: string) => {
			return Effect.map(Ref.get(known), ({ models }) => {
				return models.find((model) => valueOf(model) === value) ?? splitValue(value);
			});
		},
	};
});

/** The options of a session. There are none until Pi told the driver the model and the models that it can use. */
function optionsOf({ model, models, levels, thinkingLevel }: Known): ConfigurationOption[] {
	if (model === undefined || models.length === 0) return [];

	const options = [select(modelOption, "Model", valueOf(model), choicesWith(model, models))];

	if (thinkingLevel !== undefined && levels.length > 1)
		options.push(select(thinkingLevelOption, "Thinking level", thinkingLevel, levels.map(levelChoice)));

	return options;
}

/** The choices of the models. Pi can run a model that its list does not hold, such as one that a session file names. */
function choicesWith(model: Model, models: ReadonlyArray<Model>): ConfigurationOptionChoice[] {
	const choices = models.map(modelChoice);
	const isListed = choices.some((choice) => choice.value === valueOf(model));

	return isListed ? choices : [modelChoice(model), ...choices];
}

function select(
	identifier: typeof modelOption | typeof thinkingLevelOption,
	name: string,
	currentValue: string,
	choices: ConfigurationOptionChoice[],
): ConfigurationOption {
	return { identifier, name, category: identifier, control: { type: "select", currentValue, choices } };
}
