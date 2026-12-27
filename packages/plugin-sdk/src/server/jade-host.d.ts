/** The module that the runner of plugins gives them. Its name has no version, unlike the one in `wit/host.wit`. */
declare module "jade:host/programs" {
	export const find: typeof import("./generated/jade-host-programs.d.ts").find;

	export const run: typeof import("./generated/jade-host-programs.d.ts").run;
}

declare module "jade:host/background-programs" {
	export const start: typeof import("./generated/jade-host-background-programs.d.ts").start;

	export const read: typeof import("./generated/jade-host-background-programs.d.ts").read;

	export const release: typeof import("./generated/jade-host-background-programs.d.ts").release;
}

declare module "jade:host/changes" {
	export const answerLook: typeof import("./generated/jade-host-changes.d.ts").answerLook;

	export const answerFile: typeof import("./generated/jade-host-changes.d.ts").answerFile;

	export const fail: typeof import("./generated/jade-host-changes.d.ts").fail;
}

declare module "jade:host/worktrees" {
	export const answerList: typeof import("./generated/jade-host-worktrees.d.ts").answerList;

	export const answerCheck: typeof import("./generated/jade-host-worktrees.d.ts").answerCheck;

	export const fail: typeof import("./generated/jade-host-worktrees.d.ts").fail;
}

/** The `src/server.ts` of the plugin that a build bundles. */
declare module "jade:plugin" {
	export const plugin: import("./plugin.ts").Plugin;
}
