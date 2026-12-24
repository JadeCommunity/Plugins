import type { TestPrograms } from "@jade/plugin-sdk/test";

import { expect, test } from "bun:test";

import { TestHost } from "@jade/plugin-sdk/test";
import { Effect } from "effect";

import { plugin } from "../src/server.ts";

const supported = { tag: "supported" } as const;

function detectWith(programs: TestPrograms) {
	return Effect.runPromise(TestHost.inBun(plugin, { programs }).detect("pi"));
}

function detect(standardOutput: string) {
	return detectWith({ pi: () => ({ standardOutput }) });
}

test("the version is the first line that `pi --version` prints", async () => {
	const calls: unknown[] = [];

	const status = await detectWith({
		pi: (parameters) => {
			calls.push(parameters);

			return { standardOutput: "\n 1.8.0 \nmore" };
		},
	});

	expect(status).toEqual({ version: "1.8.0", signIn: { tag: "unknown" }, support: supported });
	expect(calls).toEqual([["--version"]]);
});

test("the oldest version, a pre-release of it and newer ones are supported", async () => {
	for (const version of ["1.8.0", "1.8.0-rc.1", "v1.10.0", "2.0.1"])
		expect(await detect(version)).toMatchObject({ version, support: supported });
});

test("an older version is not supported, and the hint names both", async () => {
	for (const version of ["1.7.9", "0.9.1"]) {
		const hint = `Pi ${version} is older than 1.8.0, the oldest version that this plugin supports. Update Pi.`;

		expect(await detect(version)).toMatchObject({ version, support: { tag: "unsupported", val: hint } });
	}
});

test("a version that cannot be read does not stop a session", async () => {
	expect(await detect("not a version")).toMatchObject({ version: "not a version", support: supported });
	expect(await detect("\n")).toMatchObject({ version: undefined, support: supported });
});

test("a program that fails gives no version", async () => {
	const failures: TestPrograms[] = [
		{},
		{ pi: () => ({ exitCode: 1, standardOutput: "1.8.0" }) },
		{ pi: () => "ProgramTimedOut" },
		{ pi: () => "ProgramNotDeclared" },
		{ pi: () => "ProgramOutputTooLarge" },
	];

	for (const programs of failures)
		expect(await detectWith(programs)).toMatchObject({ version: undefined, support: supported });
});
