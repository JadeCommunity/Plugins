import type { ServerBundle } from "../build/index.ts";
import type { HostPrograms } from "../server/programs.ts";
import type { Server } from "../server/serve.ts";

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { Data, Effect, Predicate, Schema } from "effect";

import { readableStack } from "../build/readable-stack.ts";
import { wasi } from "./wasi.ts";

/** The runner is not built yet. */
export class RunnerMissing extends Data.TaggedError("RunnerMissing") {
	public override get message(): string {
		return "The runner of Host is not built. Run `devenv tasks run plugins:runner`.";
	}
}

/** Why the code of a plugin failed, as the runner tells the host. */
const Failure = Schema.Struct({ message: Schema.String, stack: Schema.String });

type Failure = typeof Failure.Type;

const isFailure = Schema.is(Failure);

/** How important an entry of the log is, as the runner tells the host. */
export type LogLevel = "debug" | "information" | "warning" | "error";

type Imports = ReturnType<typeof wasi> & {
	"jade:host/programs": HostPrograms;
	"jade:runner/reports": { fail: (failure: Failure) => void; log: (level: LogLevel, text: string) => void };
};

/** An instance of the component `jade-runner`. */
type Instance = Server & { script: { load: (source: string, driver: boolean) => void } };

type RunnerModule = {
	instantiate: (getCoreModule: (path: string) => WebAssembly.Module, imports: Imports) => Instance;
};

/** What the test gives the plugin, and where its log goes. */
export type RunnerHost = {
	readonly programs: HostPrograms;
	readonly log: (level: LogLevel, text: string) => void;
	readonly now: () => number;
};

const folder = fileURLToPath(new URL("../../dist/runner/", import.meta.url));

/** The compiled parts of the runner. Compiling takes most of the time of a first instance, and the parts hold no state. */
const modules = new Map<string, WebAssembly.Module>();

/** Loads a `server.js` into a new instance of the runner. */
export const loadInRunner = Effect.fnUntraced(function* (bundle: ServerBundle, host: RunnerHost) {
	const { instantiate } = yield* loadRunner();
	const read = (path: string) => Effect.promise(() => Bun.file(path).text());
	const source = yield* read(bundle.server);
	const sourceMap = yield* read(bundle.sourceMap);

	let failure: Failure | undefined;

	const instance = instantiate((path) => compiled(path), {
		...wasi(host.now),
		"jade:host/programs": host.programs,
		"jade:runner/reports": {
			log: host.log,
			fail: (reported) => {
				failure = reported;
			},
		},
	});

	/** Runs a call. The runner reports a failure of the plugin beside the answer, which then means nothing. */
	const call = <Answer>(run: () => Answer): Answer => {
		failure = undefined;

		const answer = run();

		if (failure !== undefined) throw errorOf(failure, sourceMap);

		return answer;
	};

	yield* Effect.sync(() => load(instance, source, sourceMap));

	const { agents, driver } = instance;

	const server: Server = {
		agents: {
			detect: (agent, settings) => call(() => agents.detect(agent, settings)),
		},
		driver: {
			start: (session) => call(() => driver.start(session)),
			onOutput: (session, line) => call(() => driver.onOutput(session, line)),
			onCommand: (session, command) => call(() => driver.onCommand(session, command)),
			onExit: (session, code) => call(() => driver.onExit(session, code)),
			listModels: (agent, settings) => call(() => driver.listModels(agent, settings)),
			onListingOutput: (agent, line) => call(() => driver.onListingOutput(agent, line)),
		},
	};

	return server;
});

function load(instance: Instance, source: string, sourceMap: string): void {
	try {
		instance.script.load(source, true);
	} catch (error) {
		if (Predicate.hasProperty(error, "payload") && isFailure(error.payload)) throw errorOf(error.payload, sourceMap);

		throw error;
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
