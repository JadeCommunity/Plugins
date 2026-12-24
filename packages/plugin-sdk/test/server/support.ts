import type { AgentFunctions, AgentSession } from "../../src/server/index.ts";
import type { HostPrograms } from "../../src/server/programs.ts";
import type { Server } from "../../src/server/serve.ts";

import { Effect, Schema } from "effect";

import { openUnion } from "../../src/contract/index.ts";
import { Agent, Plugin, SignIn, Support } from "../../src/server/index.ts";
import { serve } from "../../src/server/serve.ts";

/** The messages of an agent that exists only in the tests. */
export const Message = openUnion("type", {
	say: { text: Schema.String },
	work: {},
});

export type Message = typeof Message.Type;

type OpenSession = AgentFunctions<Message, unknown>["session"];

/** An agent that says nothing about itself. */
export const detect = () => Effect.succeed({ signIn: SignIn.Unknown(), support: Support.Supported() });

/** An agent that offers nothing. */
export const offer = () => Effect.succeed({ arguments: [], messages: [], onMessage: () => Effect.succeedNone });

/** A host without programs. */
export const noPrograms: HostPrograms = {
	find: () => undefined,
	run: () => {
		throw failure("not-found");
	},
};

/** An error as the runner gives those of the host: its case is the payload. */
export function failure(payload: string): Error {
	return Object.assign(new Error("the program did not run"), { payload });
}

/** A session that does nothing, with some of its functions replaced. */
export function sessionWith(events: Partial<AgentSession<Message>>): AgentSession<Message> {
	return { arguments: [], onMessage: () => Effect.void, onPrompt: () => Effect.void, onCancel: Effect.void, ...events };
}

/** The server of a plugin with one agent, `test`, which opens its sessions with `session`. */
export function serverWith(session: OpenSession): Server {
	const agent = Agent.make({ identifier: "test", message: Message }, { detect, session, offer });

	return serve(Plugin.make({ agents: [agent] }), noPrograms);
}

/** Starts a session as the host does for a new one. */
export function start(server: Server, session = "session-1") {
	return server.driver.start({ session, agent: "test", folder: "/project", plan: '{"entries":[]}', settings: [] });
}

export function say(text: string): string {
	return JSON.stringify({ type: "say", text });
}

/** What a driver writes to the agent, as text. */
export function written(text: string) {
	return { tag: "write" as const, val: new TextEncoder().encode(`${text}\n`) };
}
