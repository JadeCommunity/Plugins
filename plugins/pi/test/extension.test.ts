import type { BeforeAgentStart, Pi } from "../extension/jade.ts";

import { beforeEach, expect, test } from "bun:test";

import jade, { guidance } from "../extension/jade.ts";

const access = {
	JADE_PROGRAM: "/opt/jade",
	JADE_SOCKET: "/state/host.sock",
	JADE_SESSION_SECRET: "0123456789abcdef",
};

/** Loads the extension as Pi does, and gives what it asked of Pi. */
function load() {
	const servers = new Map<string, unknown>();
	const handlers: ((event: BeforeAgentStart) => void)[] = [];

	const pi: Pi = {
		registerMcpServer: (name, server) => void servers.set(name, server),
		on: (_event, handler) => void handlers.push(handler),
	};

	jade(pi);

	return { servers, handlers };
}

beforeEach(() => {
	Reflect.deleteProperty(globalThis, Symbol.for("jade.access"));
});

test("Pi gets the server of the host, and its commands get nothing of it", () => {
	Object.assign(process.env, access);

	const { servers } = load();

	expect(servers.get("jade")).toEqual({
		command: "/opt/jade",
		args: ["mcp"],
		env: { JADE_SOCKET: "/state/host.sock", JADE_SESSION_SECRET: "0123456789abcdef" },
		exposure: "direct",
		description: expect.any(String),
	});

	for (const name of Object.keys(access)) expect(process.env[name]).toBeUndefined();
});

test("Pi still has the server when it loads the extension again", () => {
	Object.assign(process.env, access);
	load();

	expect(load().servers.has("jade")).toBe(true);
});

test("each turn has the guidance beside the sections of others", () => {
	Object.assign(process.env, access);

	const { handlers } = load();
	const event: BeforeAgentStart = { systemPromptOptions: { sections: { other: "stays" } } };

	for (const handler of handlers) handler(event);

	expect(event.systemPromptOptions.sections).toEqual({ other: "stays", jade: guidance });
});

test("a Pi that no session of Jade started is left alone", () => {
	const { servers, handlers } = load();

	expect([servers.size, handlers.length]).toEqual([0, 0]);
});
