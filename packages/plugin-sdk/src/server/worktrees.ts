import type { ProjectRepositories, WorktreeCheck } from "../contract/index.ts";
import type { BackgroundPrograms } from "./background.ts";
import type { Effect } from "effect";

/** A worktree that Jade is about to take away. */
export type CheckedWorktree = {
	/** The first folder of the repository. */
	readonly repository: string;

	/** The absolute path of the worktree. */
	readonly folder: string;
};

/**
 * What a plugin knows about repositories and their worktrees, which `plugin.toml` declares with
 * `exports = ["worktree-events"]` (T-0248).
 *
 * The plugin only looks. Jade makes the worktrees and takes them away. It waits 30 seconds for an answer, and the person
 * reads the message of an error.
 */
export type Worktrees = {
	/**
	 * Finds the repositories in which a session of the project in `folder` can work: the one that has the folder, or else
	 * those right inside of it.
	 */
	readonly list: (folder: string) => Effect.Effect<ProjectRepositories, Error, BackgroundPrograms>;

	/**
	 * Finds what would be lost with a worktree. Without a reason to keep it, Jade takes it away. So what the plugin cannot
	 * find out is a reason with a `problem`, or an error.
	 */
	readonly check: (worktree: CheckedWorktree) => Effect.Effect<WorktreeCheck, Error, BackgroundPrograms>;
};
