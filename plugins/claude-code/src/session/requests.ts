import type { ControlRequest } from "../requests.ts";

import { Session } from "@jade/plugin-sdk/server";
import { Effect, Ref } from "effect";

import { controlRequest, numberedRequest } from "../requests.ts";

/** The requests that the driver sends to Claude Code. */
export type Requests = Effect.Success<typeof makeRequests>;

/** Makes the requests of a session, each with the next number. */
export const makeRequests = Effect.gen(function* () {
	const session = yield* Session;
	const lastNumber = yield* Ref.make(0);

	return {
		/** Sends a request and gives its identifier, which Claude Code repeats in its answer. */
		send: Effect.fnUntraced(function* (request: ControlRequest) {
			const identifier = numberedRequest(yield* Ref.updateAndGet(lastNumber, (last) => last + 1));

			yield* session.send(controlRequest(identifier, request));

			return identifier;
		}),
	};
});
