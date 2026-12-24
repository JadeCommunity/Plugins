import type { Failure, find, run } from "./generated/jade-host-programs.d.ts";

import { Context, Data, Duration, Effect, Option, Predicate } from "effect";

type ProgramFields = {
	/** The name of the program that the plugin asked for. */
	readonly program: string;
};

/** `plugin.toml` does not name the program, or does not declare `interfaces = ["programs"]`. */
export class ProgramNotDeclared extends Data.TaggedError("ProgramNotDeclared")<ProgramFields> {
	public override get message(): string {
		return `the plugin.toml of the plugin does not let it run ${this.program}`;
	}
}

/** The program is not on the PATH of the host. */
export class ProgramNotFound extends Data.TaggedError("ProgramNotFound")<ProgramFields> {
	public override get message(): string {
		return `${this.program} is not on the PATH of the host`;
	}
}

/** The program ran for longer than its limit, and the host stopped it. */
export class ProgramTimedOut extends Data.TaggedError("ProgramTimedOut")<ProgramFields> {
	public override get message(): string {
		return `${this.program} ran for longer than its limit`;
	}
}

/** The program wrote more than its limit, and the host stopped it. */
export class ProgramOutputTooLarge extends Data.TaggedError("ProgramOutputTooLarge")<ProgramFields> {
	public override get message(): string {
		return `${this.program} wrote more than its limit`;
	}
}

/** Why a program did not run to its end. */
export type ProgramError = ProgramNotDeclared | ProgramNotFound | ProgramTimedOut | ProgramOutputTooLarge;

/** What a program printed and how it ended. */
export type ProgramOutput = {
	/** The exit code. One that is not zero is no error. */
	readonly exitCode: number;
	readonly standardOutput: string;
	readonly standardError: string;
};

/** The limits of one run. */
export type ProgramLimits = {
	/** How long the program may run. */
	readonly timeout: Duration.Input;

	/** How many bytes the program may write to its standard output, and as many to its standard error. */
	readonly outputBytes: number;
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
			limits: ProgramLimits,
		) => Effect.Effect<ProgramOutput, ProgramError>;
	}
>()("@jade/plugin-sdk/Programs") {}

/** The module `jade:host/programs`, or what stands in for it in a test. */
export type HostPrograms = { readonly find: typeof find; readonly run: typeof run };

const errors: Record<Failure, new (fields: ProgramFields) => ProgramError> = {
	"not-declared": ProgramNotDeclared,
	"not-found": ProgramNotFound,
	"output-too-large": ProgramOutputTooLarge,
	"timed-out": ProgramTimedOut,
};

/** The service over the functions of the host. */
export function makePrograms(host: HostPrograms): Programs["Service"] {
	return {
		find: (program) => Effect.sync(() => Option.fromUndefinedOr(host.find(program))),

		run: (program, parameters, limits) => {
			return Effect.suspend(() => {
				try {
					const output = host.run(program, [...parameters], {
						timeoutMilliseconds: Math.ceil(Duration.toMillis(limits.timeout)),
						outputBytes: limits.outputBytes,
					});

					return Effect.succeed(output);
				} catch (cause) {
					// The host gives its error as the payload of the one that is thrown. Any other is a mistake in the call.
					if (!Predicate.hasProperty(cause, "payload") || !isFailure(cause.payload)) return Effect.die(cause);

					return Effect.fail(new errors[cause.payload]({ program }));
				}
			});
		},
	};
}

function isFailure(payload: unknown): payload is Failure {
	return Predicate.isString(payload) && Object.hasOwn(errors, payload);
}
