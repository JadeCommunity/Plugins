import type { JsonValue } from "@jade/plugin-sdk/server";

import { expect } from "bun:test";

import { Effect } from "effect";

import { openTurn, testEverywhere, toolUse, updatesOf } from "../support.ts";

const command = "cd src\nbun test |\n\ttail -5\n";

testEverywhere("a call that runs a command has the whole of it, apart from the words of the model about it", (host) => {
	return Effect.gen(function* () {
		const session = yield* openTurn(host);

		const callOf = Effect.fnUntraced(function* (name: string, input: JsonValue) {
			const [call] = updatesOf(yield* session.write(toolUse(name, input)), "session/toolCall");

			return call;
		});

		const description = "Run the tests";
		const described = { title: description, command: { text: command, description } };

		for (const name of ["Bash", "Monitor", "PowerShell"])
			expect(yield* callOf(name, { command, description })).toMatchObject(described);

		expect((yield* callOf("Bash", { command, description: "" }))?.command).toEqual({ text: command });
		expect((yield* callOf("Bash", { command }))?.command).toEqual({ text: command });

		// What an argument of that name holds is up to the MCP server.
		expect((yield* callOf("mcp__shop__order", { command: "refund" }))?.command).toBeUndefined();
	});
});
