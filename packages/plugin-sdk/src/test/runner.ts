import type { Answering } from "../server/answering.ts";
import type { HostBackgroundPrograms } from "../server/make-background.ts";
import type { HostPrograms } from "../server/programs.ts";
import type { ChangeEvents, HostChanges } from "../server/serve-changes.ts";
import type { HostWorktrees, WorktreeEvents } from "../server/serve-worktrees.ts";
import type { Answer, Server } from "../server/serve.ts";

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { Effect, Schema } from "effect";
import { build } from "tsdown";

import { readableStack } from "../build/readable-stack.ts";
import { wasi } from "./wasi.ts";

/** The runner is not built yet. */
export class RunnerMissing extends Schema.TaggedError<RunnerMissing>()("RunnerMissing", {}) {
	public override get message(): string {
		return "The runner of Host is not built. Run `devenv tasks run plugins:runner`.";
	}
}

/** Why the code of a plugin failed, as the runner tells the host. */
const Failure = Schema.Struct({ message: Schema.String, stack: Schema.String });

type Failure = typeof Failure.Type;

/** What the runner throws for a `server.js` that does not load. */
const isLoadError = Schema.is(Schema.Struct({ payload: Failure }));

/** How important an entry of the log is, as the runner tells the host. */
export type LogLevel = "debug" | "information" | "warning" | "error";

type Imports = ReturnType<typeof wasi> & {
	"jade:host/background-programs": HostBackgroundPrograms;
	"jade:host/changes": HostChanges;
	"jade:host/programs": HostPrograms;
	"jade:host/worktrees": HostWorktrees;
	"jade:runner/reports": { fail: (failure: Failure) => void; log: (level: LogLevel, text: string) => void };
};

/** What a plugin has to export besides `agents`. */
type Exports = {
	readonly driver: boolean;
	readonly programEvents: boolean;
	readonly changeEvents: boolean;
	readonly worktreeEvents: boolean;
};

/** An instance of the component `jade-runner`. */
type Instance = PluginServer & {
	script: { load: (source: string, exports: Exports) => void };
};

type RunnerModule = {
	instantiate: (getCoreModule: (path: string) => WebAssembly.Module, imports: Imports) => Instance;
};

/** What the host calls in a plugin. One without a view of changes, or that knows no repositories, has no functions for it. */
export type PluginServer = Server &
	Pick<Answering, "programEvents"> & { readonly changeEvents: ChangeEvents; readonly worktreeEvents: WorktreeEvents };

/** What the test gives the plugin, and where its log goes. */
export type RunnerHost = {
	readonly programs: HostPrograms;
	readonly background: HostBackgroundPrograms;
	readonly changes: HostChanges;
	readonly worktrees: HostWorktrees;
	readonly log: (level: LogLevel, text: string) => void;
	readonly now: () => number;
};

const folder = fileURLToPath(new URL("../../dist/runner/", import.meta.url));

/** The compiled parts of the runner. Compiling takes most of the time of a first instance, and the parts hold no state. */
const modules = new Map<string, WebAssembly.Module>();

/** The bundles of the plugins, by their folders. Each one is built once for all the tests of a process. */
const bundles = new Map<string, Promise<Bundle>>();

type Bundle = { readonly source: string; readonly sourceMap: string };

/**
 * Bundles the plugin in `plugin` with its `tsdown.config.ts`, and loads it into a new instance of the runner. It gives the
 * function that calls the instance.
 */
export const loadInRunner = Effect.fnUntraced(function* (plugin: string, host: RunnerHost) {
	const { instantiate } = yield* loadRunner();
	const bundle = bundles.get(plugin) ?? bundleOf(plugin);

	bundles.set(plugin, bundle);

	const { source, sourceMap } = yield* Effect.promise(() => bundle);

	let failure: Failure | undefined;

	const instance = instantiate((path) => compiled(path), {
		...wasi(host.now),
		"jade:host/background-programs": host.background,
		"jade:host/changes": host.changes,
		"jade:host/programs": host.programs,
		"jade:host/worktrees": host.worktrees,
		"jade:runner/reports": {
			log: host.log,
			fail: (reported) => {
				failure = reported;
			},
		},
	});

	yield* Effect.sync(() => load(instance, source, sourceMap));

	/** Runs a call. The runner reports a failure of the plugin beside the answer, which then means nothing. */
	const call = <Value>(run: (server: PluginServer) => Answer<Value>): Answer<Value> => {
		failure = undefined;

		const answer = run(instance);

		if (failure !== undefined) throw errorOf(failure, sourceMap);

		return answer;
	};

	return call;
});

async function bundleOf(plugin: string): Promise<Bundle> {
	await build({ cwd: plugin, logLevel: "error" });

	const read = (file: string) => Bun.file(join(plugin, "dist", file)).text();

	return { source: await read("server.js"), sourceMap: await read("server.js.map") };
}

function load(instance: Instance, source: string, sourceMap: string): void {
	// The host knows it from `plugin.toml`. A bundle has the module exactly when it answers there.
	const answersIn = (module: string) => source.includes(`"jade:host/${module}"`);

	try {
		instance.script.load(source, {
			driver: true,
			programEvents: answersIn("background-programs"),
			changeEvents: answersIn("changes"),
			worktreeEvents: answersIn("worktrees"),
		});
	} catch (error) {
		throw isLoadError(error) ? errorOf(error.payload, sourceMap) : error;
	}
}

/** The error of a failure, with the places of its stack in the sources of the plugin. */
function errorOf(failure: Failure, sourceMap: string): Error {
	const error = new Error(failure.message);

	error.stack = `${failure.message}\n${readableStack(failure.stack, sourceMap)}`;

	return error;
}

function loadRunner(): Effect.Effect<RunnerModule, RunnerMissing> {
	return Effect.tryPromise({ try: () => import(`${folder}runner.js`), catch: () => new RunnerMissing() });
}

function compiled(path: string): WebAssembly.Module {
	const known = modules.get(path);

	if (known !== undefined) return known;

	const module = new WebAssembly.Module(readFileSync(`${folder}${path}`));

	modules.set(path, module);

	return module;
}
