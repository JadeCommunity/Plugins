import type { Detection } from "@jade/plugin-sdk/server";

import { Programs, SignIn, Support, supportSince } from "@jade/plugin-sdk/server";
import { Effect, Option } from "effect";

/** The oldest version of Claude Code that the plugin supports. It is the oldest one that has a recording (D-0080). */
const oldestVersion = { agent: "Claude Code", version: "2.1.332", update: "Update it with `claude update`." };

/** What the person reads when Claude Code is not signed in. */
export const signInHint =
	"Claude Code is not signed in. Sign in on the host with `claude auth login`, then look for agents again.";

/** Runs `claude`. A run that did not get to its end gives nothing, whatever the reason. */
const runClaude = Effect.fnUntraced(function* (...parameters: string[]) {
	const programs = yield* Programs;
	const limits = { timeout: "10 seconds", outputBytes: 4096 } as const;

	return yield* Effect.option(programs.run("claude", parameters, limits));
});

/** Reads the version of Claude Code and whether it is signed in. */
export const detect = Effect.fn("ClaudeCode.detect")(function* () {
	const output = Option.filter(yield* runClaude("--version"), ({ exitCode }) => exitCode === 0);

	// A program that does not run says nothing about the sign-in.
	if (Option.isNone(output)) return { signIn: SignIn.Unknown(), support: Support.Supported() };

	const version = versionOf(output.value.standardOutput);
	const detection: Detection = {
		version,
		signIn: yield* detectSignIn(),
		support: supportSince(oldestVersion, version),
	};

	return detection;
});

/** `claude auth status` ends with 0 when Claude Code is signed in and with 1 when it is not. */
const detectSignIn = Effect.fnUntraced(function* () {
	const status = Option.getOrUndefined(yield* runClaude("auth", "status"));

	if (status?.exitCode === 0) return SignIn.SignedIn();

	if (status?.exitCode === 1) return SignIn.Required({ hint: signInHint });

	return SignIn.Unknown();
});

/** The version in the output of `claude --version`, such as `2.1.332 (Claude Code)`. */
function versionOf(output: string): string | undefined {
	return /^\s*(\d+\.\d+\.\d+(?:[-+][\w.+-]+)?)(?:\s|$)/.exec(output)?.[1];
}
