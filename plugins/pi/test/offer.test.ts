import type { JsonValue } from "@jade/plugin-sdk/server";

import { expect, test } from "bun:test";

import { TestHost } from "@jade/plugin-sdk/test";
import { Effect } from "effect";

import { plugin } from "../src/server.ts";
import { refusal, success } from "./support.ts";

const reasoning = { id: "medium", provider: "local", reasoning: true };

/** The models that the plugin offers after the lines of Pi. */
async function offerAfter(...lines: JsonValue[]) {
	const host = TestHost.inBun(plugin);

	await Effect.runPromise(host.listModels("pi"));

	const offers = await Effect.runPromise(
		Effect.forEach(lines, (line) => Effect.map(host.listingOutput("pi", JSON.stringify(line)), ({ offer }) => offer)),
	);

	return offers.findLast((offer) => offer !== undefined)?.models;
}

/** The answer of Pi to `get_state`, on a model at a thinking level. */
function state(level: string, model: JsonValue = reasoning): JsonValue {
	return success("get_state", { model, thinkingLevel: level });
}

async function effortsOf(model: JsonValue) {
	const models = await offerAfter(success("get_available_models", { models: [model] }));

	return models?.[0]?.efforts?.map((effort) => effort.value);
}

test("a model starts on the default level of the person only where it offers it", async () => {
	const models = [
		{ ...reasoning, id: "large", thinkingLevelMap: { xhigh: "xhigh" } },
		reasoning,
		{ id: "small", provider: "local", reasoning: false },
	];

	const offered = await offerAfter(state("xhigh"), success("get_available_models", { models }));

	expect(offered?.map((model) => model.defaultEffort)).toEqual(["xhigh", undefined, undefined]);
});

test("no model has a default level when Pi starts on one that does not reason, or does not say its state", async () => {
	const available = success("get_available_models", { models: [reasoning] });
	const small = { id: "small", provider: "local", reasoning: false };

	expect((await offerAfter(state("off", small), available))?.[0]?.defaultEffort).toBeUndefined();
	expect((await offerAfter(available))?.[0]?.defaultEffort).toBeUndefined();
});

test("a model that does not reason offers no effort", async () => {
	expect(await effortsOf({ id: "small", provider: "local", reasoning: false })).toBeUndefined();
});

test("a model that reasons offers the levels of its map, and those up to high without one", async () => {
	const thinkingLevelMap = { minimal: null, xhigh: "xhigh", max: null };

	expect(await effortsOf(reasoning)).toEqual(["off", "minimal", "low", "medium", "high"]);
	expect(await effortsOf({ ...reasoning, thinkingLevelMap })).toEqual(["off", "low", "medium", "high", "xhigh"]);
});

test("a model says which images it takes, and one that takes only text says nothing", async () => {
	const models = [
		{ ...reasoning, id: "sees", input: ["text", "image"] },
		{ ...reasoning, id: "reads", input: ["text"] },
		{ ...reasoning, id: "older" },
	];

	const offered = await offerAfter(success("get_available_models", { models }));

	expect(offered?.map((model) => model.images)).toEqual([
		{ mediaTypes: ["image/png", "image/jpeg", "image/gif", "image/webp"] },
		undefined,
		undefined,
	]);
});

test("no other line gives the models", async () => {
	expect(
		await offerAfter("not JSON", success("get_state", {}), refusal("get_available_models", "no"), {
			type: "agent_settled",
		}),
	).toBeUndefined();
});
