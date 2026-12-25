import type { ClaudeMessage, MessageOf } from "../messages.ts";
import type { PromptContent } from "@jade/plugin-sdk/contract";

import { Session } from "@jade/plugin-sdk/server";
import { Context, Effect, Layer, Ref } from "effect";

import { signInHint } from "../detection.ts";
import { interrupt, userMessage } from "../requests.ts";
import { stopReasonOf, usageOf } from "../result.ts";
import { ContextUsage } from "./context-usage.ts";
import { Conversation } from "./conversation.ts";
import { Permissions } from "./permissions.ts";
import { Questions } from "./questions.ts";
import { Requests } from "./requests.ts";
import { ToolCalls } from "./tool-calls.ts";

/** The turn of a session. The host starts it when it sends a prompt, and the driver ends it. */
export class Turn extends Context.Service<
	Turn,
	{
		readonly start: (prompt: ReadonlyArray<PromptContent>) => Effect.Effect<void>;

		/** Cancels the turn. It ends here and not with its `result`, so that the person can send another prompt at once. */
		readonly cancel: Effect.Effect<void>;

		/** Whether a message belongs to a cancelled turn. Claude Code goes on with that one until its `result`. */
		readonly discards: (message: ClaudeMessage) => Effect.Effect<boolean>;

		/** Ends the turn that Claude Code finished, when one runs. */
		readonly finish: (result: MessageOf<"result">) => Effect.Effect<void>;

		/** Says that the person has to sign in to Claude Code. The host ends the turn and the process for it. */
		readonly endForSignIn: Effect.Effect<void>;

		/** The process of Claude Code ended, and the turn with it. */
		readonly exit: Effect.Effect<void>;
	}
>()("@jade/claude-code/session/Turn") {
	public static readonly layer = Layer.effect(
		Turn,
		Effect.gen(function* () {
			const session = yield* Session;
			const requests = yield* Requests;
			const conversation = yield* Conversation;
			const contextUsage = yield* ContextUsage;
			const parts = [yield* ToolCalls, conversation, yield* Permissions, yield* Questions];

			const running = yield* Ref.make(false);

			/** Whether the `result` of a cancelled turn is still to come. */
			const discarding = yield* Ref.make(false);

			/** Closes what the turn left open, and says whether one ran. */
			const close = Effect.andThen(
				Effect.forEach(parts, (part) => part.close, { discard: true }),
				Ref.getAndSet(running, false),
			);

			return Turn.of({
				start: Effect.fnUntraced(function* (prompt) {
					yield* Ref.set(running, true);
					yield* session.send(userMessage(prompt));
				}),

				cancel: Effect.gen(function* () {
					if (!(yield* Ref.get(running))) return;

					yield* Ref.set(discarding, true);
					yield* requests.send(interrupt);
					yield* close;
					yield* session.endTurn("cancelled");
				}),

				discards: ({ type }) => (type === "result" ? Ref.getAndSet(discarding, false) : Ref.get(discarding)),

				finish: Effect.fnUntraced(function* (result) {
					if (!(yield* Ref.get(running))) return;

					yield* close;

					const usage = usageOf(result, yield* conversation.contextTokens);

					if (usage !== undefined) yield* contextUsage.onTurnEnd(usage);

					yield* session.endTurn(stopReasonOf(result));
				}),

				endForSignIn: Effect.andThen(close, session.requireSignIn(signInHint)),

				exit: Effect.gen(function* () {
					if (yield* close) yield* session.endTurn("agentExited");
				}),
			});
		}),
	);
}
