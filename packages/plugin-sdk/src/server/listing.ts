import type { JsonValue } from "./session.ts";
import type { Effect } from "effect";

import { Context } from "effect";

/** The agent during a listing: what a driver writes to it after the first messages. */
export class Listing extends Context.Service<
	Listing,
	{
		/** Writes a message to the standard input of the agent, as one line of JSON. With an offer, nothing is written. */
		readonly send: (message: JsonValue) => Effect.Effect<void>;
	}
>()("@jade/plugin-sdk/Listing") {}
