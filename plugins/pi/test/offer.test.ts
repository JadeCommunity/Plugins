import type { JsonValue } from "@jade/plugin-sdk/server";

import { expect, test } from "bun:test";

import { TestHost } from "@jade/plugin-sdk/test";
import { Effect } from "effect";

import { plugin } from "../src/server.ts";
import { refusal, success } from "./support.ts";

/** A model of the Pi of a test, with its thinking levels and the one that the settings have for it alone. */
type TestModel = {
	readonly id: string;
	readonly levels: ReadonlyArray<string>;
	readonly own?: string;
	readonly input?: ReadonlyArray<string>;
};

type Command = { readonly type: string; readonly modelId?: string };

type Settings = {
	/** The level that the settings have for every model. */
	readonly level?: string;

	/** The model that Pi starts on, which is the first one otherwise. */
	readonly start?: string;

	/** The models that Pi lists and does not change to. */
	readonly refused?: ReadonlyArray<string>;

	/** How long a change of the model takes, in milliseconds. */
	readonly delay?: number;
};

const everyLevel = ["off", "minimal", "low", "medium", "high"];

const large: TestModel = { id: "large", levels: [...everyLevel, "xhigh"] };
const medium: TestModel = { id: "medium", levels: everyLevel };
const narrow: TestModel = { id: "narrow", levels: ["low", "high"] };
const silent: TestModel = { id: "silent", levels: ["off"] };

/** The level that Pi takes on a model for `level`: that one, the next one that the model has, or its last. */
function clamp({ levels }: TestModel, level: string): string {
	const order = large.levels;

	return levels.find((known) => order.indexOf(known) >= order.indexOf(level)) ?? levels.at(-1) ?? "off";
}

/** A Pi that answers commands, whose own default is `medium`. */
function makePi(models: ReadonlyArray<TestModel>, { level, start, refused = [] }: Settings) {
	const find = (id: string | undefined) => models.find((model) => model.id === id);
	const describe = ({ id, input = [] }: TestModel) => ({ id, provider: "local", input });

	let model = find(start) ?? models[0] ?? silent;
	let current = clamp(model, model.own ?? level ?? "medium");

	return ({ type, modelId }: Command): JsonValue => {
		switch (type) {
			case "get_available_models":
				return success(type, { models: models.map(describe) });
			case "get_state":
				return success(type, { model: describe(model), thinkingLevel: current });
			case "get_available_thinking_levels":
				return success(type, { levels: [...model.levels] });
			case "cycle_thinking_level":
				if (model.levels.length === 1) return success(type);

				current = model.levels[(model.levels.indexOf(current) + 1) % model.levels.length] ?? current;

				return success(type, { level: current });
			case "set_model":
				if (modelId === undefined || refused.includes(modelId)) return refusal(type, "No API key");

				model = find(modelId) ?? model;
				current = clamp(model, model.own ?? level ?? current);

				return success(type, describe(model));
			default:
				return refusal(type, "The test has no such command");
		}
	};
}

/** The models that the plugin offers for a Pi, and the commands that it sent. */
async function offerOf(models: ReadonlyArray<TestModel>, settings: Settings = {}) {
	const host = TestHost.inBun(plugin);
	const pi = makePi(models, settings);

	let time = 0;

	host.setTime(time);

	const { input } = await Effect.runPromise(host.listModels("pi"));
	const commands = [...input] as Command[];

	for (const command of commands) {
		if (command.type === "set_model") host.setTime((time += settings.delay ?? 0));

		const { offer, written } = await Effect.runPromise(host.listingOutput("pi", JSON.stringify(pi(command))));

		if (offer !== undefined) return { models: offer.models, commands: commands.map(({ type }) => type) };

		commands.push(...(written as ReadonlyArray<Command>));
	}

	throw new Error("the plugin asks for nothing more, and gave no offer");
}

/** The level that each model starts on, by its identifier. */
async function startsOf(models: ReadonlyArray<TestModel>, settings?: Settings) {
	const offer = await offerOf(models, settings);

	return Object.fromEntries(
		offer.models.map(({ value, defaultEffort }) => [value.slice("local/".length), defaultEffort]),
	);
}

test("a model offers the levels that Pi gives for it, also ones that the plugin has never heard of", async () => {
	const { models } = await offerOf([medium, { id: "new", levels: ["calm", "eager"] }, silent]);

	expect(models.map(({ efforts }) => efforts?.map(({ value }) => value))).toEqual([
		everyLevel,
		["calm", "eager"],
		undefined,
	]);
});

test("the driver asks for each model of the list, and for no other", async () => {
	const { commands } = await offerOf([medium, large, silent]);

	expect(commands.slice(0, 2)).toEqual(["get_state", "get_available_models"]);
	expect(commands.filter((type) => type === "get_available_thinking_levels")).toHaveLength(3);
	expect(commands.filter((type) => type === "set_model")).toHaveLength(6);
	expect((await offerOf([])).commands).toHaveLength(2);
});

test("a model starts on the level of the settings, as Pi puts it on one that the model has", async () => {
	const models = [large, medium, silent, narrow];

	expect(await startsOf(models, { level: "xhigh" })).toEqual({
		large: "xhigh",
		medium: "high",
		silent: undefined,
		narrow: "high",
	});

	for (const start of ["large", "silent", "narrow"])
		expect(await startsOf(models, { level: "off", start })).toMatchObject({
			large: "off",
			medium: "off",
			narrow: "low",
		});
});

test("the level that the settings have for one model goes before the one for all", async () => {
	const own = { ...medium, id: "own", own: "high" };

	expect(await startsOf([large, own, medium, narrow], { level: "low" })).toEqual({
		large: "low",
		own: "high",
		medium: "low",
		narrow: "low",
	});
});

test("without a level in the settings, a model starts where Pi started, when it has that level", async () => {
	const levels = everyLevel.filter((level) => level !== "medium");

	for (const own of levels) {
		const models = [silent, { ...medium, id: "own", own }, medium, narrow, large];

		expect(await startsOf(models, { start: "large" })).toEqual({
			silent: undefined,
			own,
			medium: "medium",
			narrow: undefined,
			large: "medium",
		});
	}
});

test("nothing says the default of Pi when the settings have a level for the model of the start alone", async () => {
	const own = { ...medium, id: "own", own: "high" };

	expect(await startsOf([medium, own, large], { start: "own" })).toEqual({
		medium: undefined,
		own: "high",
		large: undefined,
	});
});

test("nothing says the default of Pi when it starts on a model that does not reason", async () => {
	expect(await startsOf([medium, silent, large], { start: "silent" })).toMatchObject({
		medium: undefined,
		large: undefined,
	});
});

test("a model does not get the start of one that may lack the default of Pi", async () => {
	const two = { id: "two", levels: ["off", "high"] };

	// Pi starts `two` on `high` because it has no `medium`, which the other models have.
	expect(await startsOf([two, medium, { ...two, id: "other" }])).toEqual({
		two: "high",
		medium: undefined,
		other: "high",
	});
});

test("a model that Pi does not change to has no levels, and the others keep theirs", async () => {
	const { models } = await offerOf([medium, large, narrow], { level: "low", refused: ["large"] });

	expect(models.map(({ defaultEffort }) => defaultEffort)).toEqual(["low", undefined, "low"]);
	expect(models[1]).toEqual({ value: "local/large", name: "large", description: "local" });
});

test("the list comes without the last levels when Pi takes too long to change the model", async () => {
	const models = Array.from({ length: 20 }, (_, index) => ({ ...medium, id: `model-${index}` }));
	const offer = await offerOf(models, { level: "low", delay: 1000 });
	const withLevels = offer.models.filter(({ efforts }) => efforts !== undefined);

	expect(offer.models).toHaveLength(20);
	expect(withLevels.length).toBeWithin(1, 10);
});

test("a model says which images it takes, and one that takes only text says nothing", async () => {
	const { models } = await offerOf([
		{ ...medium, id: "sees", input: ["text", "image"] },
		{ ...medium, id: "reads", input: ["text"] },
	]);

	expect(models.map((model) => model.images)).toEqual([
		{ mediaTypes: ["image/png", "image/jpeg", "image/gif", "image/webp"] },
		undefined,
	]);
});

test("a line that answers no command changes nothing", async () => {
	const host = TestHost.inBun(plugin);

	await Effect.runPromise(host.listModels("pi"));

	for (const line of ["not JSON", JSON.stringify({ type: "thinking_level_changed", level: "low" })])
		expect(await Effect.runPromise(host.listingOutput("pi", line))).toEqual({ written: [] });
});
