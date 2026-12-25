import { expect, test } from "bun:test";

import { commandsIn, openSession } from "../support.ts";

test("a new session starts Pi in RPC mode and asks for what the session shows", async () => {
	const { launch } = await openSession();

	expect(launch.arguments).toEqual(["--mode", "rpc"]);

	expect(commandsIn(launch.actions)).toEqual([
		"get_state",
		"get_available_models",
		"get_available_thinking_levels",
		"get_commands",
	]);
});

test("a resumed session gives Pi its own identifier of the session, which Pi may not have written yet", async () => {
	const { launch } = await openSession({ agentSession: "01a2-b3" });

	expect(launch.arguments).toEqual(["--mode", "rpc", "--session-id", "01a2-b3"]);
});

test("a picked model gives Pi its provider, its identifier with the slashes, and the thinking level", async () => {
	const { launch } = await openSession({ model: { model: "example/anthropic/claude-haiku-5-5", effort: "low" } });

	expect(launch.arguments.slice(2)).toEqual([
		"--provider",
		"example",
		"--model",
		"anthropic/claude-haiku-5-5",
		"--thinking",
		"low",
	]);
});

test("a picked model without a provider or a level gives Pi only the model", async () => {
	const { launch } = await openSession({ model: { model: "local-model" } });

	expect(launch.arguments.slice(2)).toEqual(["--model", "local-model"]);
});
