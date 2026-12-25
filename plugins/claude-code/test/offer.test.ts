import type { JsonValue } from "@jade/plugin-sdk/server";
import type { TestHost } from "@jade/plugin-sdk/test";

import { expect } from "bun:test";

import { Effect } from "effect";

import { answerTo, refusalOf, testEverywhere } from "./support.ts";

/** What a listing gives for the lines of Claude Code, one after the other. */
const list = Effect.fnUntraced(function* (host: TestHost.TestHost, ...messages: JsonValue[]) {
	yield* host.listModels("claude-code");

	return yield* Effect.forEach(messages, (message) => {
		return Effect.map(host.listingOutput("claude-code", JSON.stringify(message)), ({ offer }) => offer);
	});
});

testEverywhere("the offer has the modes of Jade, and the default of the person as Claude Code tells it", (host) => {
	return Effect.gen(function* () {
		const cases = [
			{ mode: "plan", added: [] },
			{
				mode: "bypassPermissions",
				added: [
					{
						value: "bypassPermissions",
						name: "Bypass permissions",
						description: "Edits files and runs commands without asking.",
						unrestricted: true,
					},
				],
			},
			{ mode: "aLaterMode", added: [{ value: "aLaterMode", name: "aLaterMode" }] },
			{ mode: null, added: [] },
		];

		for (const { mode, added } of cases) {
			const [offer] = yield* list(host, answerTo("jade-1", { models: [], current_permission_mode: mode }));

			expect(offer?.defaultMode).toBe(mode ?? undefined);
			expect(offer?.modes?.slice(0, 3).map(({ value }) => value)).toEqual(["default", "acceptEdits", "plan"]);
			expect(offer?.modes?.slice(3)).toEqual(added);
		}
	});
});

testEverywhere("a model has its value for a name when Claude Code gives none, and no effort without levels", (host) => {
	return Effect.gen(function* () {
		const [offer] = yield* list(host, answerTo("jade-1", { models: [{ value: "local" }] }));

		expect(offer?.models).toMatchObject([{ value: "local", name: "local", efforts: [] }]);
	});
});

testEverywhere("every model takes images, because Claude Code does not say which ones do", (host) => {
	return Effect.gen(function* () {
		const [offer] = yield* list(host, answerTo("jade-1", { models: [{ value: "default" }, { value: "haiku" }] }));

		expect(offer?.models).toHaveLength(2);

		for (const { images } of offer?.models ?? [])
			expect(images).toEqual({ mediaTypes: ["image/png", "image/jpeg", "image/gif", "image/webp"] });
	});
});

testEverywhere("only the answer to initialize gives the offer", (host) => {
	return Effect.gen(function* () {
		const others = [
			"not an object",
			{ type: "system", subtype: "init", session_id: "claude-1" },
			answerTo("jade-7", { models: [{ value: "opus" }] }),
			refusalOf("jade-1"),
		];

		expect(yield* list(host, ...others)).toEqual(others.map(() => undefined));
	});
});

testEverywhere("a new listing forgets the effort of the one before", (host) => {
	return Effect.gen(function* () {
		const models = answerTo("jade-1", { models: [{ value: "large", supportedEffortLevels: ["high"] }] });

		yield* list(host, answerTo("jade-settings", { applied: { effort: "high" } }));

		const [offer] = yield* list(host, models);

		expect(offer?.models[0]?.defaultEffort).toBeUndefined();
	});
});
