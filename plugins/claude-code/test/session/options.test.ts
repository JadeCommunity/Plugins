import type { ConfigurationOption } from "@jade/plugin-sdk/contract";
import type { HostAction } from "@jade/plugin-sdk/test";

import { expect } from "bun:test";

import { Effect } from "effect";

import { answerTo, openSession, refusalOf, result, testEverywhere, updatesOf, writtenBy } from "../support.ts";

const models = [
	{ value: "default", displayName: "Default", resolvedModel: "model-a", supportedEffortLevels: ["low", "high"] },
	{ value: "haiku", resolvedModel: "model-b" },
];

/** The answer to `initialize` of a Claude Code that started in the mode `mode`. */
function initializeAnswer(mode = "default") {
	return answerTo("jade-1", { models, current_permission_mode: mode });
}

/** The current value of each option in the options that a driver published, and nothing when it published none. */
function valuesOf(actions: ReadonlyArray<HostAction>) {
	const options = optionsOf(actions);

	return options && Object.fromEntries(options.map(({ identifier, control }) => [identifier, control.currentValue]));
}

function optionsOf(actions: ReadonlyArray<HostAction>): ReadonlyArray<ConfigurationOption> | undefined {
	const [update] = updatesOf(actions, "session/configurationOptions");

	return update?.configurationOptions as ReadonlyArray<ConfigurationOption> | undefined;
}

function choicesOf(actions: ReadonlyArray<HostAction>, identifier: string) {
	const control = optionsOf(actions)?.find((option) => option.identifier === identifier)?.control;

	return control?.type === "select" ? control.choices : [];
}

testEverywhere("the options show once Claude Code lists its models, as the person picked them", (host) => {
	return Effect.gen(function* () {
		const picked = yield* openSession(host, { model: { model: "haiku" }, mode: "plan" });

		expect(valuesOf(picked.launch.actions)).toBeUndefined();
		expect(valuesOf(yield* picked.write(initializeAnswer("plan")))).toEqual({ model: "haiku", permissionMode: "plan" });

		// Claude Code does not list this model any more. The effort holds, so the option shows it beside the levels.
		const other = yield* openSession(host, { model: { model: "opus", effort: "max" } });
		const shown = yield* other.write(initializeAnswer());

		expect(valuesOf(shown)).toEqual({ model: "default", effort: "max", permissionMode: "default" });
		expect(choicesOf(shown, "effort").map(({ name }) => name)).toEqual(["Low", "High", "Max"]);
	});
});

testEverywhere("a mode that asks nothing shows only when it holds, and is marked (D-0145)", (host) => {
	return Effect.gen(function* () {
		const session = yield* openSession(host);
		const marks = (actions: ReadonlyArray<HostAction>) => {
			return choicesOf(actions, "permissionMode").map(({ value, unrestricted }) => [value, unrestricted]);
		};

		const offered = [
			["default", undefined],
			["acceptEdits", undefined],
			["plan", undefined],
		];

		const status = (permissionMode: string) => ({ type: "system", subtype: "status", permissionMode });

		expect(marks(yield* session.write(initializeAnswer()))).toEqual(offered);
		expect(marks(yield* session.write(status("bypassPermissions")))).toEqual([...offered, ["bypassPermissions", true]]);
		expect(marks(yield* session.write(status("aLaterMode")))).toEqual([...offered, ["aLaterMode", undefined]]);
		expect(yield* session.write(status("aLaterMode"))).toEqual([]);
	});
});

testEverywhere("the options follow what Claude Code tells at the start of a turn", (host) => {
	return Effect.gen(function* () {
		const session = yield* openSession(host);

		yield* session.write(initializeAnswer());

		const start = { type: "system", subtype: "init", session_id: "claude-1", model: "model-b", permissionMode: "plan" };
		const started = yield* session.write(start);

		expect(updatesOf(started, "session/details")).toEqual([
			{ kind: "session/details", session: "session-1", agentSession: "claude-1" },
		]);
		expect(valuesOf(started)).toEqual({ model: "haiku", permissionMode: "plan" });
		expect(yield* session.write(start)).toEqual([]);
	});
});

testEverywhere("a turn that names no model keeps the one that holds", (host) => {
	return Effect.gen(function* () {
		const session = yield* openSession(host);
		const listed = [{ value: "default", resolvedModel: "model-a" }, { value: "local" }];

		yield* session.write(answerTo("jade-1", { models: listed, current_permission_mode: "default" }));

		const started = yield* session.write({ type: "system", subtype: "init", permissionMode: "plan" });

		expect(valuesOf(started)).toEqual({ model: "default", permissionMode: "plan" });
	});
});

testEverywhere("a change of the person shows when Claude Code accepts it", (host) => {
	return Effect.gen(function* () {
		const session = yield* openSession(host);

		yield* session.write(initializeAnswer());

		const changes = [
			{ option: "model", value: "haiku", request: { subtype: "set_model", model: "haiku" } },
			{ option: "permissionMode", value: "plan", request: { subtype: "set_permission_mode", mode: "plan" } },
			{ option: "model", value: "default", request: { subtype: "set_model", model: "default" } },
			{
				option: "effort",
				value: "low",
				request: { subtype: "apply_flag_settings", settings: { effortLevel: "low" } },
			},
		];

		for (const [index, { option, value, request }] of changes.entries()) {
			const identifier = `jade-${index + 2}`;
			const asked = yield* session.command({ changeConfiguration: { option, value: { type: "select", value } } });

			expect(asked).toEqual([{ write: { type: "control_request", request_id: identifier, request } }]);
			expect(valuesOf(yield* session.write(answerTo(identifier, {})))).toMatchObject({ [option]: value });
		}
	});
});

testEverywhere("a change that Claude Code refuses shows the value that holds", (host) => {
	return Effect.gen(function* () {
		const session = yield* openSession(host);

		yield* session.write(initializeAnswer());
		yield* session.command({ changeConfiguration: { option: "model", value: { type: "select", value: "bogus" } } });

		expect(valuesOf(yield* session.write(refusalOf("jade-2")))).toEqual({
			model: "default",
			permissionMode: "default",
		});
		expect(yield* session.write(refusalOf("jade-2"))).toEqual([]);
	});
});

testEverywhere("an answer to a change shows also while a cancelled turn goes on", (host) => {
	return Effect.gen(function* () {
		const session = yield* openSession(host);

		yield* session.write(initializeAnswer());
		yield* session.prompt;
		yield* session.command("cancel");
		yield* session.command({ changeConfiguration: { option: "model", value: { type: "select", value: "haiku" } } });

		expect(valuesOf(yield* session.write(answerTo("jade-3", {})))).toMatchObject({ model: "haiku" });
		expect(yield* session.write(result())).toEqual([]);
	});
});

testEverywhere("an option or a value that the plugin does not know asks nothing", (host) => {
	return Effect.gen(function* () {
		const session = yield* openSession(host);
		const select = { type: "select", value: "1" } as const;
		const boolean = { type: "boolean", value: true } as const;

		expect(yield* session.command({ changeConfiguration: { option: "temperature", value: select } })).toEqual([]);
		expect(yield* session.command({ changeConfiguration: { option: "toString", value: select } })).toEqual([]);
		expect(yield* session.command({ changeConfiguration: { option: "model", value: boolean } })).toEqual([]);
	});
});

testEverywhere("a session without a permission mode or an effort shows neither", (host) => {
	return Effect.gen(function* () {
		const session = yield* openSession(host);

		expect(valuesOf(yield* session.write(answerTo("jade-1", { models })))).toEqual({ model: "default" });
		expect(yield* session.write(answerTo("jade-settings", { applied: { effort: null } }))).toEqual([]);
		expect(writtenBy(yield* session.write(answerTo("jade-settings", {})))).toEqual([]);
	});
});
