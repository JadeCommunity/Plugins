import type { Detection } from "@jade/plugin-sdk/server";

import { Programs, SignIn, Support } from "@jade/plugin-sdk/server";
import { Effect } from "effect";

/** The oldest version of Pi that the plugin supports. It is the version that the recordings were made with. */
const oldestVersion = [1, 8, 0] as const;

/** A semantic version. The part after the three numbers says that it is a pre-release or names the build. */
const versionPattern = /^v*(\d+)\.(\d+)\.(\d+)(?:[-+][\dA-Za-z.+-]+)?$/;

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

		return { version, signIn: SignIn.Unknown(), support: supportOf(version) };
	},
	Effect.catchTags({
		ProgramNotDeclared: () => Effect.succeed(unknown),
		ProgramNotFound: () => Effect.succeed(unknown),
		ProgramOutputTooLarge: () => Effect.succeed(unknown),
		ProgramTimedOut: () => Effect.succeed(unknown),
	}),
);

/** A version that cannot be read counts as supported, and a pre-release counts as its version. */
function supportOf(version: string): Support {
	const numbers = versionPattern.exec(version)?.slice(1, 4).map(Number) ?? oldestVersion;
	const differences = oldestVersion.map((oldest, index) => (numbers[index] ?? 0) - oldest);
	const firstDifference = differences.find((difference) => difference !== 0) ?? 0;

	if (firstDifference >= 0) return Support.Supported();

	return Support.Unsupported({
		hint: `Pi ${version} is older than ${oldestVersion.join(".")}, the oldest version that this plugin supports. Update Pi.`,
	});
}
