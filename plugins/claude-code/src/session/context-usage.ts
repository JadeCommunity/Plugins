import type { ControlAnswer } from "../messages.ts";
import type { ContextPart, Usage } from "@jade/plugin-sdk/contract";

import { fitParts } from "@jade/plugin-sdk/contract";
import { Session } from "@jade/plugin-sdk/server";
import { Context, Effect, Layer, Option, Ref, Schema } from "effect";

import { partsIn } from "../context-parts.ts";
import { ContextAnswer } from "../messages.ts";
import { contextRequest, controlRequest, getContextUsage } from "../requests.ts";

/**
 * What a session uses, with what fills its context.
 *
 * Claude Code gives the tokens with the end of a turn, and what they are only when the driver asks. It asks after the turn,
 * so that no prompt waits for the answer.
 */
export class ContextUsage extends Context.Service<
	ContextUsage,
	{
		/** Publishes the usage at the end of a turn, and asks for its parts. */
		readonly onTurnEnd: (usage: Usage) => Effect.Effect<void>;

		/** Publishes the usage again, with the parts that Claude Code answered. */
		readonly onAnswer: (answer: ControlAnswer) => Effect.Effect<void>;
	}
>()("@jade/claude-code/session/ContextUsage") {
	public static readonly layer = Layer.effect(
		ContextUsage,
		Effect.gen(function* () {
			const session = yield* Session;
			const usage = yield* Ref.make<Usage>({});
			const parts = yield* Ref.make<ReadonlyArray<ContextPart>>([]);

			return ContextUsage.of({
				onTurnEnd: Effect.fnUntraced(function* (used) {
					yield* Ref.set(usage, used);

					// The last parts stand in until the answer comes, a moment later.
					const lastParts = fitParts(yield* Ref.get(parts), used.usedTokens ?? 0);

					yield* session.publish({ kind: "session/usage", usage: { ...used, parts: lastParts } });
					yield* session.send(controlRequest(contextRequest, getContextUsage));
				}),

				onAnswer: Effect.fnUntraced(function* ({ subtype, response }) {
					const answer = Schema.decodeUnknownOption(ContextAnswer)(response);

					if (subtype !== "success" || Option.isNone(answer)) return;

					const current = partsIn(answer.value);
					const usedTokens = answer.value.totalTokens;

					yield* Ref.set(parts, current);
					yield* session.publish({
						kind: "session/usage",
						usage: { ...(yield* Ref.get(usage)), usedTokens, parts: current },
					});
				}),
			});
		}),
	);
}
