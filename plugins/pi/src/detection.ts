import { Programs, SignIn, supportSince } from "@jade/plugin-sdk/server";
import { Effect, Option } from "effect";

/** The oldest version of Pi that the plugin supports. It is the version that the recordings were made with. */
const oldestVersion = { agent: "Pi", version: "1.8.0", update: "Update Pi." };

/**
 * Reads the version of Pi, which is the first line that it prints. A version that cannot be read stops no session.
 *
 * Pi has no command that says whether a model provider is set up, so a session that Pi rejects for that reason says it.
 */
export const detect = Effect.fnUntraced(function* () {
	const programs = yield* Programs;
	const output = Option.getOrUndefined(yield* Effect.option(programs.run("pi", ["--version"])));
	const version = output?.exitCode === 0 ? output.standardOutput.trim().split("\n")[0]?.trim() || undefined : undefined;

	return { version, signIn: SignIn.Unknown(), support: supportSince(oldestVersion, version) };
});
