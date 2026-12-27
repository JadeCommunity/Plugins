import type { BackgroundProgramFailed } from "@jade/plugin-sdk/server";

import { BackgroundPrograms } from "@jade/plugin-sdk/server";
import { Effect, Schema } from "effect";

import { nameOf } from "./paths.ts";

/** Enough for the list of a repository in which every file changed. It is the most that the host allows. */
const outputBytes = 16 * 1024 * 1024;

/** Git ended with an error where the plugin needs an answer. */
export class GitFailed extends Schema.TaggedError<GitFailed>()("GitFailed", {
	folder: Schema.String,
	reason: Schema.String,
}) {
	public override get message(): string {
		return `git cannot read ${nameOf(this.folder)}: ${this.reason}`;
	}
}

/** Runs git in a folder, whatever its exit code is. */
export const runGit = Effect.fnUntraced(function* (folder: string, parameters: ReadonlyArray<string>) {
	const programs = yield* BackgroundPrograms;

	return yield* programs.run("git", parameters, { folder, outputBytes });
});

/** What git writes in a folder. An exit code that is not zero is an error. */
export const readGit = Effect.fnUntraced(function* (folder: string, parameters: ReadonlyArray<string>) {
	const { exitCode, standardOutput, standardError } = yield* runGit(folder, parameters);

	if (exitCode !== 0) return yield* new GitFailed({ folder, reason: firstLineOf(standardError) });

	return standardOutput;
});

/** The parts of an output of git with `-z`, which ends each one with a zero byte. */
export function partsOf(output: string): string[] {
	return output.split("\0").slice(0, -1);
}

/** A path that git takes as it is, whatever characters it has. */
export function literal(path: string): string {
	return `:(literal)${path}`;
}

/** Whether a program did not run because of its folder, which is gone or not one of the person. */
export function isRefusedFolder({ reason }: BackgroundProgramFailed): boolean {
	return reason === "folder-refused";
}

/** The first line that a program wrote about its error. */
export function firstLineOf(text: string): string {
	return (
		text
			.trim()
			.split("\n")[0]
			?.replace(/^fatal: /, "") || "it gives no reason"
	);
}
