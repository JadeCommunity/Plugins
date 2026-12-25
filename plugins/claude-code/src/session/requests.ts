import type { ControlRequest } from "../requests.ts";

import { Session } from "@jade/plugin-sdk/server";
import { Context, Effect, Layer, Ref } from "effect";

import { controlRequest, numberedRequest } from "../requests.ts";

/** The requests that the driver sends to Claude Code, each with the next number. */
export class Requests extends Context.Service<
	Requests,
	{
		/** Sends a request and gives its identifier, which Claude Code repeats in its answer. */
		readonly send: (request: ControlRequest) => Effect.Effect<string>;
	}
>()("@jade/claude-code/session/Requests") {
	public static readonly layer = Layer.effect(
		Requests,
		Effect.gen(function* () {
			const session = yield* Session;
			const lastNumber = yield* Ref.make(0);

			return Requests.of({
				send: Effect.fnUntraced(function* (request) {
					const identifier = numberedRequest(yield* Ref.updateAndGet(lastNumber, (last) => last + 1));

					yield* session.send(controlRequest(identifier, request));

					return identifier;
				}),
			});
		}),
	);
}
