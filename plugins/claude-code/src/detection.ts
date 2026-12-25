import { Programs, SignIn, Support, supportSince } from "@jade/plugin-sdk/server";
import { Effect, Option } from "effect";

/** The oldest version of Claude Code that the plugin supports. It is the oldest one that has a recording (D-0080). */
const oldestVersion = { agent: "Claude Code", version: "2.1.332", update: "Update it with `claude update`." };

/** What the person reads when Claude Code is not signed in. */
export const signInHint =
	"Claude Code is not signed in. Sign in on the host with `claude auth login`, then look for agents again.";

/** Reads the version of Claude Code and whether it is signed in. A run that did not get to its end says nothing. */
export const detect = Effect.fnUntraced(function* () {
	const programs = yield* Programs;
	const output = Option.getOrUndefined(yield* Effect.option(programs.run("claude", ["--version"])));

	// A program that does not run says nothing about the sign-in.
	if (output?.exitCode !== 0) return { signIn: SignIn.Unknown(), support: Support.Supported() };

	const version = versionOf(output.standardOutput);
	const status = Option.getOrUndefined(yield* Effect.option(programs.run("claude", ["auth", "status"])));

	return { version, signIn: signInOf(status?.exitCode), support: supportSince(oldestVersion, version) };
});

/** `claude auth status` ends with 0 when Claude Code is signed in and with 1 when it is not. */
function signInOf(exitCode: number | undefined): SignIn {
	if (exitCode === 0) return SignIn.SignedIn();

	return exitCode === 1 ? SignIn.Required({ hint: signInHint }) : SignIn.Unknown();
}

/** The version in the output of `claude --version`, such as `2.1.332 (Claude Code)`. */
function versionOf(output: string): string | undefined {
	return /^\s*(\d+\.\d+\.\d+(?:[-+][\w.+-]+)?)(?:\s|$)/.exec(output)?.[1];
}
