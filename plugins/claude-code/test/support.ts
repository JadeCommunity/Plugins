import type { JsonValue } from "@jade/plugin-sdk/server";
import type { HostAction, PluginFailed, TestHostOptions } from "@jade/plugin-sdk/test";

import { test } from "bun:test";
import { fileURLToPath } from "node:url";

import { buildServer } from "@jade/plugin-sdk/build";
import { TestHost } from "@jade/plugin-sdk/test";
import { Effect } from "effect";

import { plugin } from "../src/server.ts";

const root = fileURLToPath(new URL("../", import.meta.url));
const bundle = await Effect.runPromise(buildServer(root));

/** Where the tests run the plugin: its sources in Bun, and its `server.js` in the runner of the host. */
export const places = [
	{ place: "Bun", makeHost: (options?: TestHostOptions) => Effect.succeed(TestHost.inBun(plugin, options)) },
	{ place: "the runner", makeHost: (options?: TestHostOptions) => TestHost.inRunner(bundle, options) },
];

/** Defines a test that runs with a new host in each place. */
export function testEverywhere(
	name: string,
	run: (host: TestHost.TestHost) => Effect.Effect<void, PluginFailed>,
	options?: TestHostOptions,
): void {
	for (const { place, makeHost } of places)
		test(`${name}, in ${place}`, () => Effect.runPromise(Effect.flatMap(makeHost(options), run)));
}

type Start = Partial<Omit<TestHost.StartOptions, "session" | "agent">>;

/** Starts a session. Each function of the result is a call of the host, and gives what the driver asked for. */
export const openSession = Effect.fnUntraced(function* (host: TestHost.TestHost, start: Start = {}) {
	const session = "session-1";
	const launch = yield* host.start({ session, agent: "claude-code", ...start });

	return {
		launch,

		/** Claude Code writes a message. */
		write: (message: JsonValue) => host.output(session, JSON.stringify(message)),

		/** The person does something. */
		command: (command: TestHost.PersonCommand) => host.command(session, command),

		prompt: host.command(session, { prompt: "Hello" }),
		exit: host.exit(session, 0),
	};
});

/** Starts a session and a turn in it. */
export const openTurn = Effect.fnUntraced(function* (host: TestHost.TestHost, start?: Start) {
	const session = yield* openSession(host, start);

	yield* session.prompt;

	return session;
});

/** The kinds of what a driver asked for, such as `write` or `session/toolCall`. */
export function kindsOf(actions: ReadonlyArray<HostAction>): string[] {
	return actions.map((action) => {
		if (action === "stop") return action;

		return updateOf(action)?.kind ?? Object.keys(action)[0] ?? "";
	});
}

type Update = { readonly kind: string; readonly [member: string]: JsonValue | undefined };

/** The updates of the kind `kind`. */
export function updatesOf(actions: ReadonlyArray<HostAction>, kind: string): Update[] {
	return actions.flatMap((action) => updateOf(action) ?? []).filter((update) => update.kind === kind);
}

function updateOf(action: HostAction): Update | undefined {
	return action !== "stop" && "emit" in action ? (action.emit as Update) : undefined;
}

/** What a driver wrote to Claude Code. */
export function writtenBy(actions: ReadonlyArray<HostAction>): JsonValue[] {
	return actions.flatMap((action) => (action !== "stop" && "write" in action ? [action.write] : []));
}

/** A block of the message `msg_1` of the model. */
export function reply(...content: JsonValue[]): JsonValue {
	return { type: "assistant", message: { id: "msg_1", content } };
}

export function toolUse(name: string, input: JsonValue, id = "toolu_1"): JsonValue {
	return reply({ type: "tool_use", id, name, input });
}

export function toolResult(content: string, isError = false, id = "toolu_1"): JsonValue {
	const block = { type: "tool_result", tool_use_id: id, content, is_error: isError };

	return { type: "user", message: { content: [block] } };
}

/** A request for the permission to use a tool, for the tool call `toolu_1`. */
export function toolRequest(name: string, input: JsonValue, request = "request-1"): JsonValue {
	return {
		type: "control_request",
		request_id: request,
		request: { subtype: "can_use_tool", tool_name: name, input, tool_use_id: "toolu_1" },
	};
}

/** The answer of Claude Code to the request `request` of the driver. */
export function answerTo(request: string, response: JsonValue): JsonValue {
	return { type: "control_response", response: { subtype: "success", request_id: request, response } };
}

export function refusalOf(request: string): JsonValue {
	return { type: "control_response", response: { subtype: "error", request_id: request, error: "not possible" } };
}

/** The end of a turn. */
export function result(members: Record<string, JsonValue | undefined> = {}): JsonValue {
	return { type: "result", subtype: "success", is_error: false, ...members };
}
