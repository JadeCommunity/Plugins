import type { ClaudeMessage } from "./messages.ts";
import type { OfferRun } from "@jade/plugin-sdk/server";

import { Effect, Option, Ref } from "effect";

import { effortIn, modelsIn, permissionModeIn } from "./answers.ts";
import { agentModel } from "./models.ts";
import { permissionModes } from "./modes.ts";
import { controlRequest, getSettings, initialize, numberedRequest, settingsRequest } from "./requests.ts";

const initializeRequest = numberedRequest(1);

/**
 * Lists the models and the permission modes of Claude Code before any session exists, with the effort and the mode that a
 * session gets when the person picks none.
 *
 * Claude Code answers in the order of the requests, so the effort is known when the models come.
 */
export const offer = Effect.fnUntraced(function* () {
	const effort = yield* Ref.make<string | undefined>(undefined);

	const onMessage = Effect.fnUntraced(function* (message: ClaudeMessage) {
		if (message.type !== "control_response" || message.response.subtype !== "success") return Option.none();

		const { request_id: request, response } = message.response;

		if (request === settingsRequest) yield* Ref.set(effort, effortIn(response));

		if (request !== initializeRequest) return Option.none();

		const defaultEffort = yield* Ref.get(effort);
		const defaultMode = permissionModeIn(response);

		return Option.some({
			models: modelsIn(response).map((model) => agentModel(model, defaultEffort)),
			modes: permissionModes(defaultMode),
			defaultMode,
		});
	});

	const run: OfferRun<ClaudeMessage> = {
		arguments: [
			"--print",
			"--input-format",
			"stream-json",
			"--output-format",
			"stream-json",
			"--verbose",
			"--no-session-persistence",
		],
		messages: [controlRequest(settingsRequest, getSettings), controlRequest(initializeRequest, initialize)],
		onMessage,
	};

	return run;
});
