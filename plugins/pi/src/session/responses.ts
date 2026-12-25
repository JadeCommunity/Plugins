import type { MessageOf } from "../messages.ts";

import { Session } from "@jade/plugin-sdk/server";
import { Context, Effect, Layer, Option, Schema } from "effect";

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
import { Commands } from "./commands.ts";
import { Configuration } from "./configuration.ts";
import { ContextUsage } from "./context-usage.ts";
import { Notices } from "./notices.ts";
import { Turn } from "./turn.ts";

type Response = MessageOf<"response">;

/** The provider that Pi reports in the place of a model when it has none. */
const noProvider = "unknown";

/** How the error of Pi to a prompt starts when no model provider is set up. */
const noProviderError = "No API key found";

/** What the person sees then. The text of Pi names `/login` and its documentation, which nobody can open from here. */
const signInHint =
	"Pi has no model provider set up. Sign in on the host: run `pi` and use /login, or add a provider to models.json in Pi's configuration folder, then look for agents again.";

/** The commands that the person asked nothing of. Without an answer, the usage of the session says less. */
const commandsOfTheUsage = new Set(["get_messages", "get_session_stats"]);

/** The answers of Pi to the commands of the driver. */
export class Responses extends Context.Service<
	Responses,
	{ readonly onResponse: (response: Response) => Effect.Effect<void> }
>()("@jade/pi/session/Responses") {
	public static readonly layer = Layer.effect(
		Responses,
		Effect.gen(function* () {
			const session = yield* Session;
			const commands = yield* Commands;
			const configuration = yield* Configuration;
			const contextUsage = yield* ContextUsage;
			const notices = yield* Notices;
			const turn = yield* Turn;

			/** What the driver does with the data of the answer to each command that Pi ran. */
			const successes = new Map([
				[
					"get_state",
					withData(
						State,
						Effect.fnUntraced(function* ({ model, thinkingLevel, sessionId, sessionName }) {
							yield* session.publish({
								kind: "session/details",
								agentSession: sessionId ?? undefined,
								title: sessionName ?? undefined,
							});

							yield* configuration.update({
								model: model && model.provider !== noProvider ? model : undefined,
								thinkingLevel: thinkingLevel ?? undefined,
							});
						}),
					),
				],
				["get_available_models", withData(AvailableModels, configuration.update, configuration.update({}))],
				[
					"get_available_thinking_levels",
					withData(AvailableThinkingLevels, configuration.update, configuration.update({})),
				],
				[
					"get_commands",
					withData(AvailableCommands, ({ commands: available }) => {
						const slashCommands = available.map(({ name, description }) => ({ name, description: description ?? "" }));

						return session.publish({ kind: "session/slashCommands", slashCommands });
					}),
				],
				["get_session_stats", withData(SessionStatistics, ({ cost }) => contextUsage.onCost(cost ?? 0))],
				["get_messages", withData(ContextMessages, ({ messages }) => contextUsage.onContext(messages))],
				[
					"set_model",
					withData(Model, (model) => {
						// A model has thinking levels of its own, which the driver asks for.
						return Effect.andThen(configuration.setModel(model), commands.send("get_available_thinking_levels"));
					}),
				],
				[
					"prompt",
					withData(PromptOutcome, ({ disposition }) => {
						// A command of an extension that Pi handled starts no run, so there is no `agent_settled` to wait for.
						return disposition === "handled" ? turn.end("turnEnded") : Effect.void;
					}),
				],
			]);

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

			return Responses.of({
				onResponse: Effect.fnUntraced(function* (response) {
					const { command, success, data } = response;

					yield* success ? (successes.get(command)?.(data) ?? Effect.void) : onFailure(response);

					if (command === "set_model") yield* commands.modelAnswered;
				}),
			});
		}),
	);
}

/** Makes the function that decodes the data of an answer and runs `run` with it, or `otherwise` when it does not fit. */
function withData<Data>(
	schema: Schema.Decoder<Data>,
	run: (data: Data) => Effect.Effect<void>,
	otherwise: Effect.Effect<void> = Effect.void,
) {
	const read = Schema.decodeUnknownOption(schema);

	return (data: Response["data"]) => Option.match(read(data), { onNone: () => otherwise, onSome: run });
}
