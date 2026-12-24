/** The module that the runner of plugins gives them. Its name has no version, unlike the one in `wit/host.wit`. */
declare module "jade:host/programs" {
	export const find: typeof import("./generated/jade-host-programs.d.ts").find;

	export const run: typeof import("./generated/jade-host-programs.d.ts").run;
}
