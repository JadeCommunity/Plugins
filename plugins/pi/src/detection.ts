import type { Detection } from "@jade/plugin-sdk/server";

import { Programs, SignIn, Support, supportSince } from "@jade/plugin-sdk/server";
import { Effect } from "effect";

/** The oldest version of Pi that the plugin supports. It is the version that the recordings were made with. */
const oldestVersion = { agent: "Pi", version: "1.8.0", update: "Update Pi." };

/** What the host shows when the plugin cannot read the version, which does not stop a session. */
const unknown: Detection = { signIn: SignIn.Unknown(), support: Support.Supported() };

/**
 * Reads the version of Pi.
 *
 * Pi has no command that says whether a model provider is set up, so a session that Pi rejects for that reason says it.
 */
export const detect = Effect.fn("Pi.detect")(
	function* () {
		const programs = yield* Programs;
		const output = yield* programs.run("pi", ["--version"], { timeout: "10 seconds", outputBytes: 4096 });

		const version = output.standardOutput
			.split("\n")
			.map((line) => line.trim())
			.find((line) => line !== "");

		if (output.exitCode !== 0 || version === undefined) return unknown;

		return { version, signIn: SignIn.Unknown(), support: supportSince(oldestVersion, version) };
	},
	Effect.catchTags({
		ProgramNotDeclared: () => Effect.succeed(unknown),
		ProgramNotFound: () => Effect.succeed(unknown),
		ProgramOutputTooLarge: () => Effect.succeed(unknown),
		ProgramTimedOut: () => Effect.succeed(unknown),
	}),
);
