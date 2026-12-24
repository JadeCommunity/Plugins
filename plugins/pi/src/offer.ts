import type { MessageOf, PiMessage } from "./messages.ts";
import type { OfferRun } from "@jade/plugin-sdk/server";

import { Effect, Option, Ref, Schema } from "effect";

import { AvailableModels, State } from "./messages.ts";
import { agentModel } from "./models.ts";

const readState = Schema.decodeUnknownOption(State);

const readModels = Schema.decodeUnknownOption(AvailableModels);

/**
 * Lists the models of Pi before any session exists, with the thinking level that a session of each one gets when the
 * person picks none.
 *
 * It asks for the state first, so that the default level is known when the models come. `--no-session` keeps Pi from
 * writing the file of a session.
 */
export const offer = Effect.fnUntraced(function* () {
	const defaultLevel = yield* Ref.make(Option.none<string>());

	const onMessage = Effect.fnUntraced(function* (message: PiMessage) {
		if (message.type !== "response" || !message.success) return Option.none();

		if (message.command === "get_state") {
			yield* Ref.set(defaultLevel, defaultLevelIn(message.data));

			return Option.none();
		}

		if (message.command !== "get_available_models") return Option.none();

		const level = Option.getOrUndefined(yield* Ref.get(defaultLevel));

		return Option.map(readModels(message.data), ({ models }) => {
			return { models: models.map((model) => agentModel(model, level)) };
		});
	});

	const run: OfferRun<PiMessage> = {
		arguments: ["--mode", "rpc", "--no-session"],
		messages: [
			{ id: "jade-state", type: "get_state" },
			{ id: "jade-1", type: "get_available_models" },
		],
		onMessage,
	};

	return run;
});

/**
 * The person's default thinking level, in the state of a run that started without `--thinking`. Pi starts a model that
 * does not reason at `off` whatever the default, so the level of such a model says nothing.
 */
function defaultLevelIn(data: MessageOf<"response">["data"]): Option.Option<string> {
	return readState(data).pipe(
		Option.filter(({ model }) => model?.reasoning === true),
		Option.flatMap(({ thinkingLevel }) => Option.fromNullOr(thinkingLevel ?? null)),
	);
}
