import type { JsonValue } from "@jade/plugin-sdk/server";
import type { HostAction, PersonCommand, StartOptions } from "@jade/plugin-sdk/test";

import { TestHost } from "@jade/plugin-sdk/test";
import { Effect, Predicate } from "effect";

import { plugin } from "../src/server.ts";

const session = "session-1";

/** Opens a session of Pi, as the host does. */
export async function openSession(options: Partial<StartOptions> = {}) {
	const host = TestHost.inBun(plugin);
	const launch = await Effect.runPromise(host.start({ session, agent: "pi", ...options }));

	return {
		launch,
		log: host.log,
		setTime: host.setTime,

		/** Gives the driver a message of Pi, or a line as it came. */
		receive: (message: JsonValue) => {
			return Effect.runPromise(host.output(session, Predicate.isString(message) ? message : JSON.stringify(message)));
		},

		command: (command: PersonCommand) => Effect.runPromise(host.command(session, command)),

		exit: () => Effect.runPromise(host.exit(session, 0)),
	};
}

/** The commands that the actions write to Pi, in order, by their types. */
export function commandsIn(actions: ReadonlyArray<HostAction>): unknown[] {
	return actions.flatMap((action) => {
		if (action === "stop" || !("write" in action)) return [];

		return [(action.write as { type: string }).type];
	});
}

/** The change of a configuration option, as the person makes it. */
export function change(option: string, value: string): PersonCommand {
	return { changeConfiguration: { option, value: { type: "select", value } } };
}

/** The start of a message of the assistant. */
export function assistantStart(timestamp: number): JsonValue {
	return { type: "message_start", message: { role: "assistant", content: [], stopReason: "pending", timestamp } };
}

/** A piece of a message that streams. */
export function piece(type: "text_delta" | "thinking_delta", delta: string): JsonValue {
	return { type: "message_update", assistantMessageEvent: { type, contentIndex: 0, delta } };
}

/** The answer of Pi to a command that it ran. */
export function success(command: string, data: JsonValue = null): JsonValue {
	return { type: "response", command, success: true, data };
}

/** The answer of Pi to a command that it refused. */
export function refusal(command: string, error: string): JsonValue {
	return { type: "response", command, success: false, error };
}
