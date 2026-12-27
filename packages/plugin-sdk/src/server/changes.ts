import type { ChangesAnswer, Comparison } from "../contract/index.ts";
import type { BackgroundPrograms, KeptOutput } from "./background.ts";
import type { FileContent } from "./generated/jade-host-changes.d.ts";
import type { Effect } from "effect";

/** A question about what changed where a session works. */
export type Look = {
	/** Jade's identifier of the session. */
	readonly session: string;

	/** The absolute path of the folder where the agent runs. */
	readonly folder: string;

	readonly comparison: Comparison;

	/** The absolute paths of the files that the agent said it edited, the last one first. */
	readonly edited: ReadonlyArray<string>;
};

/** A question about the change of one file, with the paths as the plugin gave them. */
export type FileRequest = {
	readonly session: string;
	readonly comparison: Comparison;

	/** The `folder` of the repository. */
	readonly repository: string;

	readonly path: string;
	readonly oldPath: string | undefined;
};

/** The change of a file. */
export type FileChangeContent = FileContent;

export const FileChangeContent = {
	/** The change, which a program wrote as a patch in the format of git. The host shows up to 4 MiB of one. */
	Patch: (output: KeptOutput): FileChangeContent => ({ tag: "patch", val: output.program }),

	/** The content of the file is no text. */
	Binary: (): FileChangeContent => ({ tag: "binary" }),

	/** The change is too long to show. */
	TooLarge: (): FileChangeContent => ({ tag: "too-large" }),

	/** The file does not differ any more, or is gone. */
	Gone: (): FileChangeContent => ({ tag: "gone" }),
};

/**
 * What a plugin does for its view of the kind `changes`, which `plugin.toml` declares with `[[views]]` (T-0242).
 *
 * The host asks when there is a reason to look, and waits 30 seconds for an answer. The person reads the message of an
 * error. Two questions can run at once, also for one session.
 */
export type ChangesView = {
	/** Says what changed where a session works. */
	readonly look: (look: Look) => Effect.Effect<ChangesAnswer, Error, BackgroundPrograms>;

	/** Gives the change of one file as it is now. */
	readonly readFile: (request: FileRequest) => Effect.Effect<FileChangeContent, Error, BackgroundPrograms>;
};
