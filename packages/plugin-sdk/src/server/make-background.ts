import type { BackgroundPrograms, BackgroundRun } from "./background.ts";
import type * as host from "./generated/jade-host-background-programs.d.ts";
import type { EndedProgram } from "./generated/jade-host-program-events.d.ts";

import { Duration, Effect, Schema } from "effect";

import { BackgroundProgramFailed, refusals } from "./background.ts";

/** How much of an output the host gives at once. */
const partBytes = 1024 * 1024;

/** How many bytes of a kept output a plugin sees. */
const beginningBytes = 4096;

/** The module `jade:host/background-programs`, or what stands in for it in a test. */
export type HostBackgroundPrograms = {
	readonly start: typeof host.start;
	readonly read: typeof host.read;
	readonly release: typeof host.release;
};

const readRefusal = Schema.decodeUnknownEffect(Schema.Struct({ payload: Schema.Literals(refusals) }));

/** The service over the functions of the host, and what takes the end of a program from the host. */
export function makeBackgroundPrograms(functions: HostBackgroundPrograms) {
	/** What goes on once a program ended, by its number. */
	const waiting = new Map<number, (ended: EndedProgram) => void>();

	const start = (program: string, parameters: ReadonlyArray<string>, run: BackgroundRun) => {
		const { folder, timeout = "30 seconds", outputBytes = partBytes } = run;
		const limits = { timeoutMilliseconds: Math.ceil(Duration.toMillis(timeout)), outputBytes };

		return Effect.try({
			try: () => functions.start(program, [...parameters], folder, limits),
			catch: (cause) => cause,
		}).pipe(
			Effect.catch((cause) => {
				return readRefusal(cause).pipe(
					Effect.catch(() => Effect.die(cause)),
					Effect.flatMap(({ payload: reason }) => new BackgroundProgramFailed({ program, reason })),
				);
			}),
		);
	};

	/** Runs a program until it ends, whatever its exit code is. */
	const runToEnd = Effect.fnUntraced(function* (
		program: string,
		parameters: ReadonlyArray<string>,
		run: BackgroundRun,
	) {
		const number = yield* start(program, parameters, run);

		const ended = yield* Effect.callback<EndedProgram>((resume) => {
			waiting.set(number, (result) => resume(Effect.succeed(result)));

			return Effect.sync(() => {
				waiting.delete(number);
				functions.release(number);
			});
		});

		const { outcome, outputBytes, standardError } = ended;

		if (outcome.tag !== "exited") return yield* new BackgroundProgramFailed({ program, reason: outcome.tag });

		return { number, exitCode: outcome.val, outputBytes, standardError };
	});

	/** Reads up to `length` bytes of an output as text. */
	const readText = (number: number, length: number) => {
		const decoder = new TextDecoder();
		let text = "";

		for (let offset = 0; offset < length; offset += partBytes) {
			const part = functions.read(number, offset, Math.min(partBytes, length - offset));

			text += decoder.decode(part, { stream: true });
		}

		return text + decoder.decode();
	};

	const service: BackgroundPrograms["Service"] = {
		run: (program, parameters, run) => {
			return Effect.map(runToEnd(program, parameters, run), ({ number, exitCode, outputBytes, standardError }) => {
				const standardOutput = readText(number, outputBytes);

				functions.release(number);

				return { exitCode, standardOutput, standardError };
			});
		},

		keep: (program, parameters, run) => {
			return Effect.map(runToEnd(program, parameters, run), ({ number, exitCode, outputBytes }) => {
				const beginning = readText(number, Math.min(beginningBytes, outputBytes));

				return { exitCode, outputBytes, beginning, output: { program: number } };
			});
		},

		release: ({ program }) => Effect.sync(() => functions.release(program)),
	};

	const onEnded = (ended: EndedProgram) => {
		const goOn = waiting.get(ended.program);

		waiting.delete(ended.program);
		goOn?.(ended);
	};

	return { service, onEnded };
}
