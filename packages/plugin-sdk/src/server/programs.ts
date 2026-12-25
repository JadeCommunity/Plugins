import type { find, run } from "./generated/jade-host-programs.d.ts";

import { Context, Duration, Effect, Option, Schema } from "effect";

const messages = {
	/** `plugin.toml` does not name the program, or does not declare `interfaces = ["programs"]`. */
	"not-declared": "is not in the plugin.toml of the plugin",
	"not-found": "is not on the PATH of the host",
	"output-too-large": "wrote more than its limit",
	"timed-out": "ran for longer than its limit",
};

/** A program did not run to its end. The host stops one that passes a limit. */
export class ProgramFailed extends Schema.TaggedError<ProgramFailed>()("ProgramFailed", {
	/** The name of the program that the plugin asked for. */
	program: Schema.String,

	reason: Schema.Literals(["not-declared", "not-found", "output-too-large", "timed-out"]),
}) {
	public override get message(): string {
		return `${this.program} ${messages[this.reason]}`;
	}
}

/** What a program printed and how it ended. */
export type ProgramOutput = {
	/** The exit code. One that is not zero is no error. */
	readonly exitCode: number;
	readonly standardOutput: string;
	readonly standardError: string;
};

/** The limits of one run. */
export type ProgramLimits = {
	/** How long the program may run. It is 10 seconds when left out. */
	readonly timeout?: Duration.Input;

	/** How many bytes the program may write to its standard output, and as many to its standard error. It is 4096 when left out. */
	readonly outputBytes?: number;
};

/**
 * The programs of the machine of the host (D-0034).
 *
 * A plugin reaches only the programs that its `plugin.toml` names, by name and never by path. They run without a shell.
 * Only the detection of an agent has them. A driver does no input or output, so its functions cannot ask for this service.
 */
export class Programs extends Context.Service<
	Programs,
	{
		/** The path of a program, or nothing when it is not on the PATH or `plugin.toml` does not name it. */
		readonly find: (program: string) => Effect.Effect<Option.Option<string>>;

		/** Runs a program until it ends. The whole plugin waits meanwhile, with all its fibers and timers. */
		readonly run: (
			program: string,
			parameters: ReadonlyArray<string>,
			limits?: ProgramLimits,
		) => Effect.Effect<ProgramOutput, ProgramFailed>;
	}
>()("@jade/plugin-sdk/Programs") {}

/** The module `jade:host/programs`, or what stands in for it in a test. */
export type HostPrograms = { readonly find: typeof find; readonly run: typeof run };

/** What the host throws for a program that did not run to its end. Any other error is a mistake in the call. */
const readFailure = Schema.decodeUnknownEffect(Schema.Struct({ payload: ProgramFailed.fields.reason }));

/** The service over the functions of the host. */
export function makePrograms(host: HostPrograms): Programs["Service"] {
	return {
		find: (program) => Effect.sync(() => Option.fromUndefinedOr(host.find(program))),

		run: (program, parameters, { timeout = "10 seconds", outputBytes = 4096 } = {}) => {
			const limits = { timeoutMilliseconds: Math.ceil(Duration.toMillis(timeout)), outputBytes };

			return Effect.try({ try: () => host.run(program, [...parameters], limits), catch: (cause) => cause }).pipe(
				Effect.catch((cause) => {
					return readFailure(cause).pipe(
						Effect.catch(() => Effect.die(cause)),
						Effect.flatMap(({ payload: reason }) => new ProgramFailed({ program, reason })),
					);
				}),
			);
		},
	};
}
