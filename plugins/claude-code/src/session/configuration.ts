import type { ControlAnswer, MessageOf } from "../messages.ts";
import type { Known } from "./known.ts";
import type { OptionIdentifier } from "./options.ts";
import type { ConfigurationOptionValue } from "@jade/plugin-sdk/contract";
import type { SessionStart, SettingValues } from "@jade/plugin-sdk/server";

import { Session } from "@jade/plugin-sdk/server";
import { Context, Effect, Layer, Ref } from "effect";

import { effortIn } from "../answers.ts";
import { controlRequest, getSettings, initialize, settingsRequest } from "../requests.ts";
import { withAnswer, withEffort, withModel, withPermissionMode } from "./known.ts";
import { changeRequest, isOption, optionsOf } from "./options.ts";
import { Requests } from "./requests.ts";

/** The model, the effort and the permission mode of a session, with its identifier and its title. */
export class Configuration extends Context.Service<
	Configuration,
	{
		/** Claude Code told something about the session itself. */
		readonly onSystem: (message: MessageOf<"system">) => Effect.Effect<void>;

		/** Claude Code answered a request of the driver. */
		readonly onAnswer: (answer: ControlAnswer) => Effect.Effect<void>;

		/** Asks Claude Code for a change of the person. The option changes when Claude Code accepts it. */
		readonly change: (asked: {
			readonly option: string;
			readonly value: ConfigurationOptionValue;
		}) => Effect.Effect<void>;
	}
>()("@jade/claude-code/session/Configuration") {
	/** Starts on the model that the person picked, and asks Claude Code for the rest. */
	public static readonly layer = ({ model: picked, agentSession }: SessionStart<SettingValues>) => {
		return Layer.effect(
			Configuration,
			Effect.gen(function* () {
				const session = yield* Session;
				const requests = yield* Requests;
				const known = yield* Ref.make<Known>({ model: picked?.model, effort: picked?.effort });

				/** The identifier that Claude Code gave the session. */
				const lastIdentifier = yield* Ref.make(agentSession);

				/** The changes of the person that Claude Code did not answer yet, by the identifiers of their requests. */
				const changes = new Map<string, { readonly option: OptionIdentifier; readonly value: string }>();

				const publish = Effect.gen(function* () {
					const configurationOptions = optionsOf(yield* Ref.get(known));

					if (configurationOptions !== undefined)
						yield* session.publish({ kind: "session/configurationOptions", configurationOptions });
				});

				/** Takes what Claude Code tells, and publishes the options when that changes one. */
				const update = Effect.fnUntraced(function* (change: (last: Known) => Known) {
					const last = yield* Ref.get(known);

					if ((yield* Ref.updateAndGet(known, change)) !== last) yield* publish;
				});

				const initializeRequest = yield* requests.send(initialize);

				// An effort that the person picked goes with `--effort`. Without one, only the settings say which applies.
				if (picked?.effort === undefined) yield* session.send(controlRequest(settingsRequest, getSettings));

				return Configuration.of({
					onSystem: Effect.fnUntraced(function* ({ subtype, session_id: identifier, model, permissionMode, title }) {
						// Every turn starts with `init`, which names the session, the model and the permission mode.
						if (subtype === "init") {
							if (identifier != null && (yield* Ref.getAndSet(lastIdentifier, identifier)) !== identifier)
								yield* session.publish({ kind: "session/details", agentSession: identifier });

							yield* update((last) => withPermissionMode(withModel(last, model), permissionMode));
						}

						// Claude Code changes the mode by itself too, as when it leaves the mode `plan`.
						if (subtype === "status") yield* update((last) => withPermissionMode(last, permissionMode));

						if (subtype === "session_title_changed" && title)
							yield* session.publish({ kind: "session/details", title });
					}),

					onAnswer: Effect.fnUntraced(function* ({ subtype, request_id: request, response }) {
						const accepted = subtype === "success";

						if (request === settingsRequest) {
							if (accepted) yield* update((last) => withEffort(last, effortIn(response)));

							return;
						}

						if (request === initializeRequest) {
							if (accepted) yield* Ref.update(known, (last) => withAnswer(last, response));

							return yield* publish;
						}

						const change = changes.get(request);

						if (change === undefined) return;

						changes.delete(request);

						if (accepted) yield* Ref.update(known, (last) => ({ ...last, [change.option]: change.value }));

						// After a change that Claude Code refused, the options tell the clients the value that still holds.
						yield* publish;
					}),

					change: Effect.fnUntraced(function* ({ option, value }) {
						if (!isOption(option) || value.type !== "select") return;

						const request = yield* requests.send(changeRequest(option, value.value));

						changes.set(request, { option, value: value.value });
					}),
				});
			}),
		);
	};
}
