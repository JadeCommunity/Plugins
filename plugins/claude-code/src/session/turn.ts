import type { ClaudeMessage, MessageOf } from "../messages.ts";
import type { ContextUsage } from "./context-usage.ts";
import type { Conversation } from "./conversation.ts";
import type { Permissions } from "./permissions.ts";
import type { Questions } from "./questions.ts";
import type { Requests } from "./requests.ts";
import type { ToolCalls } from "./tool-calls.ts";
import type { PromptContent } from "@jade/plugin-sdk/contract";

import { Session } from "@jade/plugin-sdk/server";
import { Effect, Ref } from "effect";

import { signInHint } from "../detection.ts";
import { interrupt, userMessage } from "../requests.ts";
import { stopReasonOf, usageOf } from "../result.ts";

type Parts = {
	readonly requests: Requests;
	readonly toolCalls: ToolCalls;
	readonly conversation: Conversation;
	readonly contextUsage: ContextUsage["Service"];
	readonly permissions: Permissions;
	readonly questions: Questions;
};

/** Makes the turn of a session. The host starts it when it sends a prompt, and the driver ends it. */
export const makeTurn = Effect.fnUntraced(function* (parts: Parts) {
	const { requests, toolCalls, conversation, contextUsage, permissions, questions } = parts;
	const session = yield* Session;
	const running = yield* Ref.make(false);

	/** Whether the `result` of a cancelled turn is still to come. */
	const discarding = yield* Ref.make(false);

	/** Closes what the turn left open, and says whether one ran. */
	const close = Effect.gen(function* () {
		yield* toolCalls.close;
		yield* conversation.close;
		yield* permissions.close;
		yield* questions.close;

		return yield* Ref.getAndSet(running, false);
	});

	return {
		start: Effect.fnUntraced(function* (prompt: ReadonlyArray<PromptContent>) {
			yield* Ref.set(running, true);
			yield* session.send(userMessage(prompt));
		}),

		/** Cancels the turn. It ends here and not with its `result`, so that the person can send another prompt at once. */
		cancel: Effect.gen(function* () {
			if (!(yield* Ref.get(running))) return;

			yield* Ref.set(discarding, true);
			yield* requests.send(interrupt);
			yield* close;
			yield* session.endTurn("cancelled");
		}),

		/** Whether a message belongs to a cancelled turn. Claude Code goes on with that one until its `result`. */
		discards: ({ type }: ClaudeMessage) => {
			return type === "result" ? Ref.getAndSet(discarding, false) : Ref.get(discarding);
		},

		/** Ends the turn that Claude Code finished, when one runs. */
		finish: Effect.fnUntraced(function* (result: MessageOf<"result">) {
			if (!(yield* Ref.get(running))) return;

			yield* close;

			const usage = usageOf(result, yield* conversation.contextTokens);

			if (usage !== undefined) yield* contextUsage.onTurnEnd(usage);

			yield* session.endTurn(stopReasonOf(result));
		}),

		/** Says that the person has to sign in to Claude Code. The host ends the turn and the process for it. */
		endForSignIn: Effect.andThen(close, session.requireSignIn(signInHint)),

		/** The process of Claude Code ended, and the turn with it. */
		exit: Effect.gen(function* () {
			if (yield* close) yield* session.endTurn("agentExited");
		}),
	};
});
