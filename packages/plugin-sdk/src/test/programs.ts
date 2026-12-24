import type { Failure } from "../server/generated/jade-host-programs.d.ts";
import type { ProgramError, ProgramOutput } from "../server/index.ts";
import type { HostPrograms } from "../server/programs.ts";

import { Predicate } from "effect";

/**
 * The programs of the host of a test, by their names. Each one takes its arguments and gives what it writes, or the error
 * of its run. A program that is not here is not found.
 */
export type TestPrograms = Readonly<
	Record<string, (parameters: ReadonlyArray<string>) => Partial<ProgramOutput> | ProgramError["_tag"]>
>;

const payloads: Record<ProgramError["_tag"], Failure> = {
	ProgramNotDeclared: "not-declared",
	ProgramNotFound: "not-found",
	ProgramOutputTooLarge: "output-too-large",
	ProgramTimedOut: "timed-out",
};

/** The functions of the host over the programs of a test. */
export function hostPrograms(programs: TestPrograms): HostPrograms {
	return {
		find: (name) => (Object.hasOwn(programs, name) ? `/usr/local/bin/${name}` : undefined),

		run: (name, parameters) => {
			const result = programs[name]?.(parameters) ?? "ProgramNotFound";

			// The host gives its error as the payload of the one that is thrown.
			if (Predicate.isString(result)) throw Object.assign(new Error(result), { payload: payloads[result] });

			return { exitCode: 0, standardOutput: "", standardError: "", ...result };
		},
	};
}
