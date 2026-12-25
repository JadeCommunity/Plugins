import type { PermissionRequest, Question, SessionUpdate, StopReason } from "../contract/index.ts";
import type { Scope } from "effect";

import { Context, Effect, Layer } from "effect";

/** A value that can be written as JSON. */
export type JsonValue =
	| null
	| boolean
	| number
	| string
	| ReadonlyArray<JsonValue>
	| { readonly [name: string]: JsonValue | undefined };

/**
 * The session that a driver translates: what it tells the host and the agent.
 *
 * The host carries everything out when the call ends, in order. When the call fails, the host gets nothing of it.
 */
export class Session extends Context.Service<
	Session,
	{
		/** Jade's identifier of the session. It stays the same when the session resumes. */
		readonly identifier: string;

		/** Publishes an update of the session to the clients. */
		readonly publish: (update: SessionUpdate) => Effect.Effect<void>;

		/** Writes a message to the standard input of the agent, as one line of JSON. */
		readonly send: (message: JsonValue) => Effect.Effect<void>;

		/** Asks the person for permission. Only a person answers (D-0034), and the answer comes to `onPermissionAnswer`. */
		readonly askPermission: (request: PermissionRequest) => Effect.Effect<void>;

		/** Asks the person a question. The answer comes to `onQuestionAnswer`. */
		readonly askQuestion: (question: Question) => Effect.Effect<void>;

		/** Ends the turn. Leave the reason out when the agent does not say why it ended. */
		readonly endTurn: (reason?: StopReason) => Effect.Effect<void>;

		/**
		 * Says that the person has to sign in to the agent, with a hint such as the command to run. The host ends the turn and
		 * the process of the agent, so a driver calls neither `endTurn` nor `stop` for it.
		 */
		readonly requireSignIn: (hint: string) => Effect.Effect<void>;

		/** Stops the process of the agent. The host then calls `onExit`. */
		readonly stop: Effect.Effect<void>;
	}
>()("@jade/plugin-sdk/Session") {}

/**
 * Runs an effect with the parts of a session, which are the services that `parts` makes.
 *
 * The parts end with the session. `Effect.provide` would end them with the effect, although the functions of the driver go
 * on using them.
 */
export function withParts<Value, Services, Parts>(
	effect: Effect.Effect<Value, never, Services>,
	parts: Layer.Layer<Parts, never, Session>,
): Effect.Effect<Value, never, Exclude<Services, Parts> | Session | Scope.Scope> {
	return Effect.flatMap(Layer.build(parts), (context) => Effect.provideContext(effect, context));
}
