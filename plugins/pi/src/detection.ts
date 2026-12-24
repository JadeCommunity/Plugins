import type { Detection } from "@jade/plugin-sdk/server";

import { Programs, SignIn, Support } from "@jade/plugin-sdk/server";
import { Effect } from "effect";

/** The oldest version of Pi that the plugin supports. It is the version that the recordings were made with. */
const oldestVersion = [1, 8, 0] as const;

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
		const version = output.standardOutput.trim().split("\n")[0];

		if (output.exitCode !== 0 || version === undefined || version === "") return unknown;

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
	const parts = /^v?(\d+)\.(\d+)\.(\d+)/.exec(version)?.slice(1).map(Number);
	const difference = parts?.map((part, index) => part - (oldestVersion[index] ?? 0)).find((part) => part !== 0) ?? 0;

	if (difference >= 0) return Support.Supported();

	return Support.Unsupported({
		hint: `Pi ${version} is older than ${oldestVersion.join(".")}, the oldest version that this plugin supports. Update Pi.`,
	});
}
