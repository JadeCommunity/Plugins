import type { ProgramFailed, ProgramOutput } from "../server/index.ts";
import type { HostPrograms } from "../server/programs.ts";

import { Predicate } from "effect";

/**
 * The programs of the host of a test, by their names. Each one takes its arguments and gives what it writes, or the reason
 * why it did not run to its end. A program that is not here is not found.
 */
export type TestPrograms = Readonly<
	Record<string, (parameters: ReadonlyArray<string>) => Partial<ProgramOutput> | ProgramFailed["reason"]>
>;

/** The functions of the host over the programs of a test. */
export function hostPrograms(programs: TestPrograms): HostPrograms {
	return {
		find: (name) => (Object.hasOwn(programs, name) ? `/usr/local/bin/${name}` : undefined),

		run: (name, parameters) => {
			const result = programs[name]?.(parameters) ?? "not-found";

			// The host gives its error as the payload of the one that is thrown.
			if (Predicate.isString(result)) throw Object.assign(new Error(result), { payload: result });

			return { exitCode: 0, standardOutput: "", standardError: "", ...result };
		},
	};
}
