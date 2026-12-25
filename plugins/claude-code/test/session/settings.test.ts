import type { JsonValue } from "@jade/plugin-sdk/server";

import { expect } from "bun:test";

import { Effect } from "effect";

import { answerTo, openSession, testEverywhere, updatesOf } from "../support.ts";

const secret = "secret-token";
const environment = { env: { ANTHROPIC_AUTH_TOKEN: secret } };

/** An answer to `get_settings` as Claude Code gives it, with the variables and the tokens of the person. */
const settings = {
	applied: { model: "model-a", effort: "low" },
	effective: environment,
	sources: [{ source: "userSettings", settings: environment }],
};

/** Answers that a later version could give. The driver reads the last ones as no message at all. */
const strangeAnswers: ReadonlyArray<JsonValue> = [
	answerTo("jade-settings", { ...settings, applied: { effort: environment } }),
	answerTo("jade-settings", { ...settings, applied: secret }),
	answerTo("jade-settings", [settings]),
	answerTo("jade-settings", secret),
	{ type: "control_response", response: { subtype: "success", request_id: 1, response: settings } },
	{ type: "control_response", response: { subtype: settings, request_id: "jade-settings", response: settings } },
	{ type: "control_response", response: secret },
	{ type: "control_response", response: [settings] },
	{ type: "control_response", ...settings },
	{ type: "system", subtype: "init", model: settings, title: [secret] },
	{ type: "result", modelUsage: { model: { contextWindow: secret } } },
	{ type: "assistant", message: settings, error: environment },
	{ type: settings, response: settings },
	[settings],
	secret,
];

testEverywhere("the settings of the person give a session the effort and nothing else", (host) => {
	return Effect.gen(function* () {
		const session = yield* openSession(host);
		const models = [{ value: "default", supportedEffortLevels: ["low", "high"] }];

		yield* session.write(answerTo("jade-1", { models }));

		const actions = yield* session.write(answerTo("jade-settings", settings));

		expect(updatesOf(actions, "session/configurationOptions")).toHaveLength(1);
		expect(JSON.stringify(actions)).toContain('"currentValue":"low"');
		expect(JSON.stringify(actions)).not.toContain(secret);
		expect(host.log).toEqual([]);
	});
});

testEverywhere("the settings of the person give the listing the effort and nothing else", (host) => {
	return Effect.gen(function* () {
		yield* host.listModels("claude-code");

		const models = [
			{ value: "large", supportedEffortLevels: ["low", "high"] },
			{ value: "small", supportedEffortLevels: ["high"] },
			{ value: "local" },
		];

		const nothing = yield* host.listingOutput("claude-code", JSON.stringify(answerTo("jade-settings", settings)));
		const { offer } = yield* host.listingOutput("claude-code", JSON.stringify(answerTo("jade-1", { models })));

		expect(nothing).toEqual({ written: [] });
		expect(offer?.models.map(({ value, defaultEffort }) => [value, defaultEffort])).toEqual([
			["large", "low"],
			["small", undefined],
			["local", undefined],
		]);
		expect(JSON.stringify(offer)).not.toContain(secret);
		expect(host.log).toEqual([]);
	});
});

testEverywhere("a line that does not fit reaches the log without its values", (host) => {
	return Effect.gen(function* () {
		const session = yield* openSession(host);

		yield* session.write(answerTo("jade-1", { models: [{ value: "default", supportedEffortLevels: ["low"] }] }));
		yield* host.listModels("claude-code");

		for (const answer of strangeAnswers) {
			const listed = yield* host.listingOutput("claude-code", JSON.stringify(answer));

			expect(JSON.stringify([yield* session.write(answer), listed])).not.toContain(secret);
		}

		const log = JSON.stringify(host.log);

		expect(log).toContain("does not fit the schema");
		expect(log).not.toContain(secret);
		expect(log).not.toContain("ANTHROPIC_AUTH_TOKEN");
	});
});
