import type { Failure } from "../../src/server/generated/jade-host-programs.d.ts";
import type { HostPrograms } from "../../src/server/programs.ts";

import { expect, test } from "bun:test";

import { Effect, Schema } from "effect";

import { Agent, Plugin, Programs, SignIn, Support, supportSince } from "../../src/server/index.ts";
import { serve } from "../../src/server/serve.ts";
import { failure, Message, noPrograms, offer } from "./support.ts";

const session = () => Effect.die("no test of the detection opens a session");

/** A plugin that says as its version what its program printed, or which error it got. */
const plugin = Plugin.make({
	agents: [
		Agent.make(
			{ identifier: "test", message: Message },
			{
				detect: () => {
					return Effect.gen(function* () {
						const programs = yield* Programs;
						const limits = { timeout: "2 seconds", outputBytes: 1024 } as const;
						const output = yield* programs.run("agent", ["--version"], limits);

						return { version: output.standardOutput, signIn: SignIn.SignedIn(), support: Support.Supported() };
					}).pipe(
						Effect.catchTag("ProgramNotFound", ({ program }) => {
							const hint = `Install ${program}`;

							return Effect.succeed({ signIn: SignIn.Required({ hint }), support: Support.Unsupported({ hint }) });
						}),
						Effect.catch((error) => {
							return Effect.succeed({ version: error._tag, signIn: SignIn.Unknown(), support: Support.Supported() });
						}),
					);
				},
				session,
				offer,
			},
		),
	],
});

function detectWith(run: HostPrograms["run"]) {
	return serve(plugin, { ...noPrograms, run }).agents.detect("test", []);
}

test("a plugin runs a program and gives its status to the host", () => {
	const calls: unknown[] = [];

	const status = detectWith((...call) => {
		calls.push(call);

		return { exitCode: 0, standardOutput: "1.2.3", standardError: "" };
	});

	expect(status).toEqual({ version: "1.2.3", signIn: { tag: "signed-in" }, support: { tag: "supported" } });
	expect(calls).toEqual([["agent", ["--version"], { timeoutMilliseconds: 2000, outputBytes: 1024 }]]);
});

test("a program that was not found is a typed error that the plugin handles", () => {
	const status = detectWith(() => {
		throw failure("not-found");
	});

	expect(status).toEqual({
		version: undefined,
		signIn: { tag: "required", val: "Install agent" },
		support: { tag: "unsupported", val: "Install agent" },
	});
});

test("every failure of the host has an error of its own", () => {
	const failures: Record<Exclude<Failure, "not-found">, string> = {
		"not-declared": "ProgramNotDeclared",
		"output-too-large": "ProgramOutputTooLarge",
		"timed-out": "ProgramTimedOut",
	};

	for (const [payload, version] of Object.entries(failures)) {
		const status = detectWith(() => {
			throw failure(payload);
		});

		expect(status).toMatchObject({ version });
	}
});

test("an error that is no failure of the host fails the call as it is", () => {
	const mistake = new TypeError("expected a string, found a number");

	const detect = () => {
		return detectWith(() => {
			throw mistake;
		});
	};

	expect(detect).toThrow(mistake);
});

test("the settings come by their keys, decoded with the schema of the plugin", () => {
	const Settings = Schema.Struct({ channel: Schema.Literals(["stable", "beta"]), retries: Schema.Number });

	const server = serve(
		Plugin.make({
			agents: [
				Agent.make(
					{ identifier: "test", message: Message, settings: Settings },
					{
						detect: ({ channel, retries }) => {
							return Effect.succeed({
								version: `${channel} ${retries}`,
								signIn: SignIn.Unknown(),
								support: Support.Supported(),
							});
						},
						session,
						offer,
					},
				),
			],
		}),
		noPrograms,
	);

	const settings = [
		{ key: "channel", value: { tag: "text" as const, val: "beta" } },
		{ key: "retries", value: { tag: "integer" as const, val: 3n } },
	];

	expect(server.agents.detect("test", settings)).toMatchObject({ version: "beta 3" });
	expect(() => server.agents.detect("test", settings.slice(1))).toThrow('["channel"]');
});

test("an agent that the plugin does not define fails the call, and the error names it", () => {
	const { agents, driver } = serve(plugin, noPrograms);
	const start = { session: "session-1", agent: "other", folder: "/project", plan: '{"entries":[]}', settings: [] };

	expect(() => agents.detect("other", [])).toThrow("plugin.toml declares the agent other");
	expect(() => driver.start(start)).toThrow("plugin.toml declares the agent other");
	expect(() => driver.listModels("other", [])).toThrow("plugin.toml declares the agent other");
});

test("a plugin supports the oldest version, a pre-release of it, and what it cannot read", () => {
	const oldest = { agent: "Agent", version: "1.8.0", update: "Update it." };

	for (const version of [
		"1.8.0",
		"1.8.0-rc.1",
		"v1.8.0+build.5",
		"1.10.0",
		"2.0.0",
		"not a version",
		"1.7",
		"",
		undefined,
	])
		expect(supportSince(oldest, version)).toEqual(Support.Supported());

	for (const version of ["1.7.9", "1.7.9-rc.1", "0.9.9", "v1.7.10"]) {
		const hint = `Agent ${version} is older than 1.8.0, the oldest version that this plugin supports. Update it.`;

		expect(supportSince(oldest, version)).toEqual(Support.Unsupported({ hint }));
	}
});
