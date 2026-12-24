import type { MessageOf } from "../messages.ts";
import type { Configuration } from "./configuration.ts";

import { Session } from "@jade/plugin-sdk/server";
import { Effect, Ref } from "effect";

import { withModel, withPermissionMode } from "./known.ts";

type System = MessageOf<"system">;

/**
 * Makes the function that takes what Claude Code tells about the session itself. `agentSession` is the identifier that
 * Claude Code gave a session that resumes.
 */
export const makeDetails = Effect.fnUntraced(function* (
	configuration: Configuration,
	agentSession: string | undefined,
) {
	const session = yield* Session;
	const lastIdentifier = yield* Ref.make(agentSession);

	/** Every turn starts with this message, which names the session, the model and the permission mode. */
	const onStart = Effect.fnUntraced(function* ({ session_id: identifier, model, permissionMode }: System) {
		if (identifier != null && (yield* Ref.getAndSet(lastIdentifier, identifier)) !== identifier)
			yield* session.publish({ kind: "session/details", agentSession: identifier });

		yield* configuration.update((known) => withPermissionMode(withModel(known, model), permissionMode));
	});

	return (message: System) => {
		switch (message.subtype) {
			case "init":
				return onStart(message);
			case "status":
				// Claude Code changes the mode by itself too, as when it leaves the mode `plan`.
				return configuration.update((known) => withPermissionMode(known, message.permissionMode));
			case "session_title_changed":
				return message.title ? session.publish({ kind: "session/details", title: message.title }) : Effect.void;
			default:
				return Effect.void;
		}
	};
});
