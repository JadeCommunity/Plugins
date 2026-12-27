import type { Duration, Effect } from "effect";

import { Context, Schema } from "effect";

const messages = {
	"argument-refused": "got an argument that the host does not pass on",
	"folder-refused": "may not run in that folder, or the folder is gone",
	"not-declared": "is not in the plugin.toml of the plugin",
	"not-found": "is not on the PATH of the host",
	"not-started": "did not start",
	"output-too-large": "wrote more than its limit",
	signaled: "was ended by a signal",
	"timed-out": "ran for longer than its limit",
	"too-many-programs": "is one too many for the host",
};

/** Why the host does not take a program at all. */
export const refusals = ["argument-refused", "not-declared", "not-found", "too-many-programs"] as const;

/** A program beside the plugin did not run to its end. */
export class BackgroundProgramFailed extends Schema.TaggedError<BackgroundProgramFailed>()("BackgroundProgramFailed", {
	/** The name of the program that the plugin asked for. */
	program: Schema.String,

	reason: Schema.Literals([...refusals, "folder-refused", "not-started", "output-too-large", "signaled", "timed-out"]),
}) {
	public override get message(): string {
		return `${this.program} ${messages[this.reason]}`;
	}
}

/** Where and within which limits a program runs. */
export type BackgroundRun = {
	/**
	 * The absolute path of the folder. The host allows the folders of projects and sessions, what is in them, and the
	 * worktrees of their repositories.
	 */
	readonly folder: string;

	/** How long the program may run. It is 30 seconds when left out, and the host allows 5 minutes. */
	readonly timeout?: Duration.Input;

	/** How many bytes the program may write. It is 1 MiB when left out, and the host allows 16. */
	readonly outputBytes?: number;
};

/** The output of a program that stays in the host. */
export type KeptOutput = {
	/** The number of the program, for the host. */
	readonly program: number;
};

/** A program that ended, and whose output stays in the host. */
export type KeptProgram = {
	readonly exitCode: number;
	readonly outputBytes: number;

	/** The first 4 KiB of the output. */
	readonly beginning: string;

	readonly output: KeptOutput;
};

/**
 * Programs that run beside the plugin (T-0241), which goes on meanwhile. They need `interfaces = ["background-programs"]`
 * in `plugin.toml`.
 *
 * As with `Programs`, only the ones that `plugin.toml` names run, and without a shell. The host runs 4 of a plugin at
 * once, and the next ones wait for their turn.
 */
export class BackgroundPrograms extends Context.Service<
	BackgroundPrograms,
	{
		/** Runs a program until it ends, and reads what it wrote. An exit code that is not zero is no error. */
		readonly run: (
			program: string,
			parameters: ReadonlyArray<string>,
			run: BackgroundRun,
		) => Effect.Effect<
			{ readonly exitCode: number; readonly standardOutput: string; readonly standardError: string },
			BackgroundProgramFailed
		>;

		/**
		 * Runs a program as `run` does, and leaves its output in the host, for a large one that goes to a client. Whoever
		 * gets it gives it on or calls `release`.
		 */
		readonly keep: (
			program: string,
			parameters: ReadonlyArray<string>,
			run: BackgroundRun,
		) => Effect.Effect<KeptProgram, BackgroundProgramFailed>;

		/** Lets the host forget an output. */
		readonly release: (output: KeptOutput) => Effect.Effect<void>;
	}
>()("@jade/plugin-sdk/BackgroundPrograms") {}
