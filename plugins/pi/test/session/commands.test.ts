import { expect, test } from "bun:test";

import { change, commandsIn, openSession, refusal, success } from "../support.ts";

const small = success("set_model", { provider: "example", id: "small", name: "Small" });

const large = success("set_model", { provider: "example", id: "large", name: "Large" });

test("the thinking level and the prompt wait until Pi changed the model", async () => {
	const { command, receive } = await openSession();

	expect(commandsIn(await command(change("model", "example/small")))).toEqual(["set_model"]);
	expect(await command(change("thinkingLevel", "low"))).toEqual([]);
	expect(await command({ prompt: "Do it." })).toEqual([]);

	expect(commandsIn(await receive(small))).toEqual(["get_available_thinking_levels", "set_thinking_level", "prompt"]);
	expect(commandsIn(await command(change("thinkingLevel", "high")))).toEqual(["set_thinking_level"]);
});

test("a model that Pi refuses does not hold the commands after it", async () => {
	const { command, receive } = await openSession();

	await command(change("model", "example/gone"));
	await command(change("thinkingLevel", "low"));
	await command({ prompt: "Do it." });

	const actions = await receive(refusal("set_model", "Model not found"));

	expect(commandsIn(actions)).toEqual(["set_thinking_level", "prompt"]);
	expect(actions).not.toContainEqual({ endTurn: expect.anything() });
});

test("a model that Pi refuses leaves the options as they were, and they show again", async () => {
	const { command, receive } = await openSession();
	const model = { provider: "example", id: "small", name: "Small", input: ["text", "image"] };

	await receive(success("get_state", { model }));

	const [options] = await receive(success("get_available_models", { models: [model] }));

	await command(change("model", "example/gone"));

	expect((await receive(refusal("set_model", "Model not found"))).at(-1)).toEqual(options);
	expect(options).toMatchObject({ emit: { kind: "session/configurationOptions" } });
});

test("a second change of model holds the commands after it again", async () => {
	const { command, receive } = await openSession();

	await command(change("model", "example/small"));
	await command(change("model", "example/large"));
	await command(change("thinkingLevel", "low"));

	expect(commandsIn(await receive(small))).toEqual(["get_available_thinking_levels", "set_model"]);
	expect(commandsIn(await receive(large))).toEqual(["get_available_thinking_levels", "set_thinking_level"]);
});

test("a cancellation drops a prompt that waits, and ends its turn", async () => {
	const { command, receive, exit } = await openSession();

	await command(change("model", "example/small"));
	await command(change("thinkingLevel", "low"));
	await command({ prompt: "Do it." });

	expect(await command("cancel")).toEqual([{ endTurn: "cancelled" }]);
	expect(commandsIn(await receive(small))).toEqual(["get_available_thinking_levels", "set_thinking_level"]);
	expect(await exit()).toEqual([]);
});

test("a process that exits while a prompt waits ends the turn", async () => {
	const { command, exit } = await openSession();

	await command(change("model", "example/small"));
	await command({ prompt: "Do it." });

	expect(await exit()).toEqual([{ endTurn: "agentExited" }]);
});

test("an option that the driver does not have changes nothing", async () => {
	const { command } = await openSession();

	expect(await command(change("temperature", "1"))).toEqual([]);
	expect(await command(change("model", "a-name-without-a-provider"))).toEqual([]);
});
