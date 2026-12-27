import type { Answering } from "./answering.ts";
import type * as worktreeEvents from "./generated/jade-host-worktree-events.d.ts";
import type * as host from "./generated/jade-host-worktrees.d.ts";
import type { Plugin } from "./plugin.ts";
import type { Worktrees } from "./worktrees.ts";

/** The module `jade:host/worktrees`, or what stands in for it in a test. */
export type HostWorktrees = {
	readonly answerList: typeof host.answerList;
	readonly answerCheck: typeof host.answerCheck;
	readonly fail: typeof host.fail;
};

/** What the host calls in a plugin that knows repositories. */
export type WorktreeEvents = Pick<typeof worktreeEvents, "onCheck" | "onList">;

/** Makes the functions that the host calls to hear about repositories and their worktrees. */
export function serveWorktrees(plugin: Plugin, worktrees: HostWorktrees, { answer }: Answering): WorktreeEvents {
	return {
		onList: ({ number, folder }) => {
			answer(
				() => worktreesOf(plugin).list(folder),
				(repositories) => worktrees.answerList(number, JSON.stringify(repositories)),
				(problem) => worktrees.fail(number, problem),
			);
		},

		onCheck: ({ number, repository, folder }) => {
			answer(
				() => worktreesOf(plugin).check({ repository, folder }),
				(check) => worktrees.answerCheck(number, JSON.stringify(check)),
				(problem) => worktrees.fail(number, problem),
			);
		},
	};
}

function worktreesOf({ worktrees }: Plugin): Worktrees {
	if (worktrees === undefined)
		throw new Error("plugin.toml declares worktree-events, and the plugin does not define its worktrees");

	return worktrees;
}
