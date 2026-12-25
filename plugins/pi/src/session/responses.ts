import type { MessageOf } from "../messages.ts";
import type { Commands } from "./commands.ts";
import type { Configuration } from "./configuration.ts";
import type { ContextUsage } from "./context-usage.ts";
import type { Notices } from "./notices.ts";
import type { Turn } from "./turn.ts";

import { Session } from "@jade/plugin-sdk/server";
import { Effect, Option, Schema } from "effect";

import {
	AvailableCommands,
	AvailableModels,
	AvailableThinkingLevels,
	ContextMessages,
	Model,
	PromptOutcome,
	SessionStatistics,
	State,
} from "../messages.ts";

type Response = MessageOf<"response">;

type Parts = {
	readonly commands: Commands;
	readonly configuration: Configuration;
	readonly contextUsage: ContextUsage["Service"];
	readonly notices: Notices;
	readonly turn: Turn;
};

/** The provider that Pi reports in the place of a model when it has none. */
const noProvider = "unknown";

/** How the error of Pi to a prompt starts when no model provider is set up. */
const noProviderError = "No API key found";

/** What the person sees then. The text of Pi names `/login` and its documentation, which nobody can open from here. */
const signInHint =
	"Pi has no model provider set up. Sign in on the host: run `pi` and use /login, or add a provider to models.json in Pi's configuration folder, then look for agents again.";

/** The commands that the person asked nothing of. Without an answer, the usage of the session says less. */
const commandsOfTheUsage = new Set(["get_messages", "get_session_stats"]);

/** Makes the function that takes the answers of Pi to the commands of the driver. */
export const makeResponses = Effect.fnUntraced(function* (parts: Parts) {
	const { commands, configuration, contextUsage, notices, turn } = parts;
	const session = yield* Session;

	const onState = Effect.fnUntraced(function* ({ data }: Response) {
		const state = readState(data);

		if (Option.isNone(state)) return;

		const { model, thinkingLevel, sessionId, sessionName } = state.value;

		yield* session.publish({
			kind: "session/details",
			agentSession: sessionId ?? undefined,
			title: sessionName ?? undefined,
		});

		yield* configuration.update({
			model: model && model.provider !== noProvider ? model : undefined,
			thinkingLevel: thinkingLevel ?? undefined,
		});
	});

	const onCommands = Effect.fnUntraced(function* ({ data }: Response) {
		const available = readCommands(data);

		if (Option.isNone(available)) return;

		yield* session.publish({
			kind: "session/slashCommands",
			slashCommands: available.value.commands.map(({ name, description }) => ({
				name,
				description: description ?? "",
			})),
		});
	});

	/** A model has thinking levels of its own, which the driver asks for. */
	const onModel = Effect.fnUntraced(function* ({ data }: Response) {
		const model = readModel(data);

		if (Option.isNone(model)) return;

		yield* configuration.setModel(model.value);
		yield* commands.send("get_available_thinking_levels");
	});

	const onSuccess = (response: Response) => {
		switch (response.command) {
			case "get_state":
				return onState(response);
			case "get_available_models":
				return configuration.update(Option.getOrElse(readModels(response.data), () => ({})));
			case "get_available_thinking_levels":
				return configuration.update(Option.getOrElse(readLevels(response.data), () => ({})));
			case "get_commands":
				return onCommands(response);
			case "get_session_stats":
				return Option.match(readStatistics(response.data), {
					onNone: () => Effect.void,
					onSome: ({ cost }) => contextUsage.onCost(cost ?? 0),
				});
			case "get_messages":
				return Option.match(readMessages(response.data), {
					onNone: () => Effect.void,
					onSome: ({ messages }) => contextUsage.onContext(messages),
				});
			case "set_model":
				return onModel(response);
			case "prompt":
				// A command of an extension that Pi handled starts no run, so there is no `agent_settled` to wait for.
				return isHandled(response) ? turn.end("turnEnded") : Effect.void;
			default:
				return Effect.void;
		}
	};

	/** Shows the error of Pi. A prompt that Pi did not accept starts no run, so its turn ends too. */
	const onFailure = Effect.fnUntraced(function* (response: Response) {
		const error = response.error ?? `Pi could not run ${response.command}.`;

		if (commandsOfTheUsage.has(response.command)) return yield* Effect.logWarning(error);

		yield* notices.show(error);

		// The options tell the host the model that still holds, which decides about the images of the next prompt.
		if (response.command === "set_model") return yield* configuration.update({});

		if (response.command !== "prompt") return;

		// Pi can do nothing before somebody signs in, and the host says so in the list of agents.
		if (error.includes(noProviderError)) return yield* turn.endForSignIn(signInHint);

		yield* turn.end("refused");
	});

	return Effect.fnUntraced(function* (response: Response) {
		yield* response.success ? onSuccess(response) : onFailure(response);

		if (response.command === "set_model") yield* commands.modelAnswered;
	});
});

const readState = Schema.decodeUnknownOption(State);

const readModel = Schema.decodeUnknownOption(Model);

const readModels = Schema.decodeUnknownOption(AvailableModels);

const readLevels = Schema.decodeUnknownOption(AvailableThinkingLevels);

const readCommands = Schema.decodeUnknownOption(AvailableCommands);

const readStatistics = Schema.decodeUnknownOption(SessionStatistics);

const readMessages = Schema.decodeUnknownOption(ContextMessages);

const readPromptOutcome = Schema.decodeUnknownOption(PromptOutcome);

function isHandled({ data }: Response): boolean {
	return Option.exists(readPromptOutcome(data), ({ disposition }) => disposition === "handled");
}
