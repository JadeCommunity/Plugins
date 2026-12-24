import type { ControlAnswer } from "../messages.ts";
import type { Known } from "./known.ts";
import type { OptionIdentifier } from "./options.ts";
import type { Requests } from "./requests.ts";
import type { ConfigurationOptionValue } from "@jade/plugin-sdk/contract";
import type { SessionStart, SettingValues } from "@jade/plugin-sdk/server";

import { Session } from "@jade/plugin-sdk/server";
import { Effect, Option, Ref } from "effect";

import { effortIn } from "../answers.ts";
import { controlRequest, getSettings, initialize, settingsRequest } from "../requests.ts";
import { makeEntries } from "./entries.ts";
import { withAnswer, withEffort } from "./known.ts";
import { changeRequest, isOption, optionsOf } from "./options.ts";

/** The model, the effort and the permission mode of a session. */
export type Configuration = Effect.Success<ReturnType<typeof makeConfiguration>>;

/** Makes the configuration of a session, which starts on the model that the person picked, and asks Claude Code for it. */
export const makeConfiguration = Effect.fnUntraced(function* (
	requests: Requests,
	picked: SessionStart<SettingValues>["model"],
) {
	const session = yield* Session;
	const known = yield* Ref.make<Known>({ model: picked?.model, effort: picked?.effort });

	/** The changes of the person that Claude Code did not answer yet, by the identifiers of their requests. */
	const changes = yield* makeEntries<{ readonly option: OptionIdentifier; readonly value: string }>();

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

	return {
		update,

		/** Claude Code answered a request of the driver. */
		onAnswer: Effect.fnUntraced(function* ({ subtype, request_id: request, response }: ControlAnswer) {
			const accepted = subtype === "success";

			if (request === settingsRequest) {
				if (accepted) yield* update((last) => withEffort(last, effortIn(response)));

				return;
			}

			if (request === initializeRequest) {
				if (accepted) yield* Ref.update(known, (last) => withAnswer(last, response));

				return yield* publish;
			}

			const change = yield* changes.take(request);

			if (Option.isNone(change)) return;

			const { option, value } = change.value;

			if (accepted) yield* Ref.update(known, (last) => ({ ...last, [option]: value }));

			// After a change that Claude Code refused, the options tell the clients the value that still holds.
			yield* publish;
		}),

		/** Asks Claude Code for a change of the person. The option changes when Claude Code accepts it. */
		change: Effect.fnUntraced(function* (asked: { option: string; value: ConfigurationOptionValue }) {
			const { option, value } = asked;

			if (!isOption(option) || value.type !== "select") return;

			const request = yield* requests.send(changeRequest(option, value.value));

			yield* changes.set(request, { option, value: value.value });
		}),
	};
});
