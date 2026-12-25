import type { TestHost, TestPrograms } from "@jade/plugin-sdk/test";

import { expect } from "bun:test";

import { Effect } from "effect";

import { testEverywhere } from "./support.ts";

type Status = Effect.Success<ReturnType<TestHost.TestHost["detect"]>>;

const signInHint =
	"Claude Code is not signed in. Sign in on the host with `claude auth login`, then look for agents again.";

/** A `claude` that prints `version` for `--version`, and ends with `status` for `auth status`. */
function claude(version: string, status = 0): TestPrograms {
	return {
		claude: (parameters) => {
			const command = parameters.join(" ");

			if (command === "--version") return { standardOutput: version };

			return command === "auth status" ? { exitCode: status } : "ProgramNotDeclared";
		},
	};
}

function testDetection(name: string, programs: TestPrograms, expected: Status) {
	testEverywhere(name, (host) => Effect.map(host.detect("claude-code"), (status) => expect(status).toEqual(expected)), {
		programs,
	});
}

const unknown = { version: undefined, signIn: { tag: "unknown" }, support: { tag: "supported" } } as const;
const signedIn = { ...unknown, signIn: { tag: "signed-in" } } as const;

for (const version of ["2.1.332", "2.1.332-beta.1", "2.2.0", "3.0.0"])
	testDetection(`the version ${version} is supported`, claude(`${version} (Claude Code)\n`), { ...signedIn, version });

for (const version of ["2.1.331", "2.0.999", "1.9.9", "2.1.331-beta.1"])
	testDetection(`the version ${version} needs an update`, claude(`${version} (Claude Code)`), {
		...signedIn,
		version,
		support: {
			tag: "unsupported",
			val: `Claude Code ${version} is older than 2.1.332, the oldest version that this plugin supports. Update it with \`claude update\`.`,
		},
	});

for (const output of ["", "not a version", "2.1 (Claude Code)", "v2.1.332"])
	testDetection(`the output "${output}" has no version and starts sessions`, claude(output), signedIn);

testDetection("a person who is not signed in gets the command that signs in", claude("2.1.332", 1), {
	...unknown,
	version: "2.1.332",
	signIn: { tag: "required", val: signInHint },
});

testDetection("another end of the status says nothing about the sign-in", claude("2.1.332", 2), {
	...unknown,
	version: "2.1.332",
});

testDetection("a program that is not there says nothing", {}, unknown);
testDetection(
	"a program that fails says nothing",
	{ claude: () => ({ exitCode: 1, standardOutput: "2.1.332" }) },
	unknown,
);
testDetection("a program that hangs says nothing", { claude: () => "ProgramTimedOut" }, unknown);
