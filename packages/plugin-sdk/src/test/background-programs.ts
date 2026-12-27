import type { EndedProgram } from "../server/generated/jade-host-program-events.d.ts";
import type { HostBackgroundPrograms } from "../server/make-background.ts";

import { Predicate } from "effect";

/** What a program beside the plugin did. */
export type TestProgramEnd = {
	readonly exitCode?: number;
	readonly standardOutput?: string | Uint8Array;
	readonly standardError?: string;
};

/** Why a program did not run to its end. */
type Failure = Exclude<EndedProgram["outcome"]["tag"], "exited">;

/**
 * Runs a program beside the plugin of a test. It gives what the program wrote, or the reason why it did not run to its
 * end, now or later.
 */
export type TestBackgroundPrograms = (
	program: string,
	parameters: ReadonlyArray<string>,
	folder: string,
) => Promise<TestProgramEnd | Failure>;

/** What the environment of a program has besides, as in the host. */
const quietGit = { GIT_TERMINAL_PROMPT: "0", GIT_ASKPASS: "", GIT_EDITOR: "false", GIT_OPTIONAL_LOCKS: "0" };

/** Runs the programs of this machine. Git reads no configuration of the person, so that a test does not depend on it. */
export const programsOfMachine: TestBackgroundPrograms = async (program, parameters, folder) => {
	const { PATH = "" } = process.env;

	try {
		const running = Bun.spawn([program, ...parameters], {
			cwd: folder,
			env: { PATH, HOME: "/nonexistent", GIT_CONFIG_NOSYSTEM: "1", ...quietGit },
			stdin: "ignore",
			stderr: "pipe",
		});

		const [standardOutput, standardError, exitCode] = await Promise.all([
			new Response(running.stdout).bytes(),
			new Response(running.stderr).text(),
			running.exited,
		]);

		return { exitCode, standardOutput, standardError };
	} catch {
		// The folder is gone. The host says the same of one that a plugin may not use.
		return "folder-refused";
	}
};

/**
 * The functions of the host over the programs of a test. `tell` gets the end of each program, as the plugin hears it in
 * a call of its own.
 */
export function hostBackgroundPrograms(
	programs: TestBackgroundPrograms,
	tell: (ended: EndedProgram) => void,
): HostBackgroundPrograms & {
	/** Takes an output as the host does for a client. */
	readonly take: (program: number) => Uint8Array | undefined;
} {
	const outputs = new Map<number, Uint8Array>();
	const encoder = new TextEncoder();
	let last = 0;

	return {
		start: (program, parameters, folder, { outputBytes }) => {
			last += 1;

			const number = last;

			const fail = (tag: Failure) => tell({ program: number, outcome: { tag }, outputBytes: 0, standardError: "" });

			void programs(program, parameters, folder).then((end) => {
				if (Predicate.isString(end)) return fail(end);

				const { exitCode = 0, standardOutput = "", standardError = "" } = end;
				const output = Predicate.isString(standardOutput) ? encoder.encode(standardOutput) : standardOutput;

				if (output.length > outputBytes) return fail("output-too-large");

				if (output.length > 0) outputs.set(number, output);

				tell({
					program: number,
					outcome: { tag: "exited", val: exitCode },
					outputBytes: output.length,
					standardError,
				});
			});

			return number;
		},

		read: (program, offset, length) => outputs.get(program)?.slice(offset, offset + Math.min(length, 1024 * 1024)),
		release: (program) => void outputs.delete(program),

		take: (program) => {
			const output = outputs.get(program);

			outputs.delete(program);

			return output;
		},
	};
}
