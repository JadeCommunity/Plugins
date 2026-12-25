import type { AgentModel } from "@jade/plugin-sdk/contract";
import type { JsonValue } from "@jade/plugin-sdk/server";

import { Option, Schema } from "effect";

import { AvailableModels, AvailableThinkingLevels, State } from "./messages.ts";
import { agentModel, valueOf } from "./models.ts";

/** What Pi says about the thinking of a model. */
type Thinking = {
	readonly levels: ReadonlyArray<string>;

	/** The level that Pi puts the model on. */
	readonly level: string;

	/** Whether the settings of the person say so, for this model or for all. */
	readonly isInSettings: boolean;
};

/**
 * A conversation with Pi: it gives the commands to send, and gets the data of their answers in the same order. A command
 * that failed has no data. In the end it gives the models.
 */
type ModelWalk = Generator<ReadonlyArray<JsonValue>, ReadonlyArray<AgentModel>, ReadonlyArray<unknown>>;

const getState = { type: "get_state" };

const readState = Schema.decodeUnknownOption(State);

const readModels = Schema.decodeUnknownOption(AvailableModels);

const readLevels = Schema.decodeUnknownOption(AvailableThinkingLevels);

/**
 * Asks Pi for its models, and for the thinking levels of each one. Pi tells the levels only for the model in use, and
 * changing that writes no setting of the person.
 *
 * On each change, Pi puts the model on the level that the settings have, and otherwise leaves the level that holds. So the
 * walk moves the level on and changes to the same model again. The level comes back when the settings have it.
 *
 * An extension of Pi can make each change slow. After `isLate`, the other models come without levels.
 */
export function* walkModels(isLate: () => boolean): ModelWalk {
	const [startData, list] = yield [getState, { type: "get_available_models" }];
	const { models } = Option.getOrElse(readModels(list), () => ({ models: [] }));
	const found = new Map<string, Thinking>();

	for (const model of models) {
		if (isLate()) break;

		const change = { type: "set_model", provider: model.provider, modelId: model.id };

		// Pi answers a change once it is done, and the commands after it could come before that.
		yield [change];

		const [before, levels] = yield [
			getState,
			{ type: "get_available_thinking_levels" },
			{ type: "cycle_thinking_level" },
			change,
		];

		const [after] = yield [getState];
		const level = levelOn(valueOf(model), before);

		if (level === undefined) continue;

		found.set(valueOf(model), {
			levels: Option.match(readLevels(levels), { onNone: () => [], onSome: (answer) => answer.levels }),
			level,
			isInSettings: levelOn(valueOf(model), after) === level,
		});
	}

	const start = startOfPi(startData, found);

	return models.map((model) => {
		const thinking = found.get(valueOf(model));

		return agentModel(model, thinking?.levels, thinking && startLevel(thinking, start));
	});
}

/** The level of Pi in the data of a state, when Pi is on `model`. */
function levelOn(model: string, data: unknown): string | undefined {
	const state = Option.getOrUndefined(readState(data));

	return state?.model && valueOf(state.model) === model ? (state.thinkingLevel ?? undefined) : undefined;
}

/**
 * The level that Pi started on by its own default, with the levels of that model. There is none when the settings have a
 * level for the model, or when it does not reason and Pi put it on its only level.
 */
function startOfPi(data: unknown, found: ReadonlyMap<string, Thinking>) {
	const { model, thinkingLevel: level } = Option.getOrElse(readState(data), (): typeof State.Type => ({}));
	const thinking = model ? found.get(valueOf(model)) : undefined;

	return level && thinking && !thinking.isInSettings ? { level, levels: thinking.levels } : undefined;
}

/**
 * The level that a new session of a model starts on, or nothing when Pi does not say it.
 *
 * Without a level in the settings that is the default of Pi, or the nearest one that the model has. Pi does not name its
 * default, so the start of the run has to show it. When this model has a level next to it that the model of the start
 * lacks, that one could be the default.
 */
function startLevel(
	{ levels, level, isInSettings }: Thinking,
	start: ReturnType<typeof startOfPi>,
): string | undefined {
	if (isInSettings) return level;

	if (start === undefined || !levels.includes(start.level)) return undefined;

	const position = levels.indexOf(start.level);
	const neighbours = [levels[position - 1], levels[position + 1]];

	return neighbours.every((next) => next === undefined || start.levels.includes(next)) ? start.level : undefined;
}
