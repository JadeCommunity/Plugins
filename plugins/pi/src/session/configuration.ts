import type { Model } from "../messages.ts";
import type { ConfigurationOption, ConfigurationOptionChoice } from "@jade/plugin-sdk/contract";

import { choiceOf, selectOption } from "@jade/plugin-sdk/contract";
import { Session } from "@jade/plugin-sdk/server";
import { Context, Effect, Layer, Ref } from "effect";

import { modelChoice, splitValue, valueOf } from "../models.ts";

/** What Pi said about the model and the thinking level. */
type Known = {
	readonly model?: Model | undefined;
	readonly models: ReadonlyArray<Model>;
	readonly levels: ReadonlyArray<string>;
	readonly thinkingLevel?: string | undefined;
};

/** The identifiers of the configuration options, which are also their categories. */
export const modelOption = "model";

export const thinkingLevelOption = "thinkingLevel";

/** The model and the thinking level of a session, which starts with nothing known. */
export class Configuration extends Context.Service<
	Configuration,
	{
		/** Takes the model that Pi changed to. Its thinking levels come with another answer, and the options with them. */
		readonly setModel: (model: Model) => Effect.Effect<void>;

		/** Takes what Pi said, and publishes the options once the driver knows enough to make them. */
		readonly update: (change: Partial<Known>) => Effect.Effect<void>;

		/** The tokens that the context of the current model holds at most. */
		readonly contextWindow: Effect.Effect<number | undefined>;

		/** The model that a value of the option names. Pi can know one that its list does not hold. */
		readonly findModel: (value: string) => Effect.Effect<Pick<Model, "id" | "provider"> | undefined>;
	}
>()("@jade/pi/session/Configuration") {
	public static readonly layer = Layer.effect(
		Configuration,
		Effect.gen(function* () {
			const session = yield* Session;
			const known = yield* Ref.make<Known>({ models: [], levels: [] });

			return Configuration.of({
				setModel: (model) => Ref.update(known, (last) => ({ ...last, model })),

				update: Effect.fnUntraced(function* (change) {
					const configurationOptions = optionsOf(yield* Ref.updateAndGet(known, (last) => ({ ...last, ...change })));

					if (configurationOptions.length > 0)
						yield* session.publish({ kind: "session/configurationOptions", configurationOptions });
				}),

				contextWindow: Effect.map(Ref.get(known), ({ model }) => model?.contextWindow ?? undefined),

				findModel: (value) => {
					return Effect.map(Ref.get(known), ({ models }) => {
						return models.find((model) => valueOf(model) === value) ?? splitValue(value);
					});
				},
			});
		}),
	);
}

/** The options of a session. There are none until Pi told the driver the model and the models that it can use. */
function optionsOf({ model, models, levels, thinkingLevel }: Known): ConfigurationOption[] {
	if (model === undefined || models.length === 0) return [];

	const options = [selectOption(modelOption, "Model", modelOption, valueOf(model), choicesWith(model, models))];

	if (thinkingLevel !== undefined && levels.length > 1)
		options.push(
			selectOption(thinkingLevelOption, "Thinking level", thinkingLevelOption, thinkingLevel, levels.map(choiceOf)),
		);

	return options;
}

/** The choices of the models. Pi can run a model that its list does not hold, such as one that a session file names. */
function choicesWith(model: Model, models: ReadonlyArray<Model>): ConfigurationOptionChoice[] {
	const choices = models.map(modelChoice);
	const isListed = choices.some((choice) => choice.value === valueOf(model));

	return isListed ? choices : [modelChoice(model), ...choices];
}
