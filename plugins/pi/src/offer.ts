import type { PiMessage } from "./messages.ts";
import type { OfferRun } from "@jade/plugin-sdk/server";

import { Effect, Option, Ref, Schema } from "effect";

import { agentModel } from "./configuration.ts";
import { AvailableModels, State } from "./messages.ts";

/**
 * Lists the models of Pi before any session exists, with the thinking level that a session of each one gets when the
 * person picks none.
 *
 * It asks for the state first, so that the default level is known when the models come. `--no-session` keeps Pi from
 * writing the file of a session.
 */
export const offer = Effect.fnUntraced(function* () {
	const defaultLevel = yield* Ref.make<string | undefined>(undefined);

	const onMessage = Effect.fnUntraced(function* (message: PiMessage) {
		if (message.type !== "response" || !message.success) return Option.none();

		if (message.command === "get_state") {
			const state = Schema.decodeUnknownOption(State)(message.data);

			// Pi starts a model that does not reason at `off` whatever the default, so its level says nothing.
			if (Option.isSome(state) && state.value.model?.reasoning === true)
				yield* Ref.set(defaultLevel, state.value.thinkingLevel);

			return Option.none();
		}

		if (message.command !== "get_available_models") return Option.none();

		const level = yield* Ref.get(defaultLevel);

		return Schema.decodeUnknownOption(AvailableModels)(message.data).pipe(
			Option.map(({ models }) => ({ models: models.map((model) => agentModel(model, level)) })),
		);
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
