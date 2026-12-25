import type { AgentOffer, ConfigurationOptionValue, Plan, PromptContent, QuestionAnswer } from "../contract/index.ts";
import type { Status } from "../server/generated/jade-host-agents.d.ts";
import type { Action, Command, Setting, Variable } from "../server/generated/jade-host-driver.d.ts";
import type { JsonValue, SettingValues } from "../server/index.ts";
import type { Plugin } from "../server/plugin.ts";
import type { Answer, Server } from "../server/serve.ts";
import type { TestPrograms } from "./programs.ts";
import type { LogLevel } from "./runner.ts";

import { Clock, Console, Context, Data, Effect, Predicate } from "effect";

import { serve } from "../server/serve.ts";
import { hostPrograms } from "./programs.ts";
import { loadInRunner } from "./runner.ts";

/** A call of the plugin failed, or its `server.js` did not load. The cause is the error of the plugin. */
export class PluginFailed extends Data.TaggedError("PluginFailed")<{ readonly cause: unknown }> {
	public override get message(): string {
		return this.cause instanceof Error ? (this.cause.stack ?? this.cause.message) : String(this.cause);
	}
}

/** What a driver asked of the host, with its JSON decoded, as the recordings write it. */
export type HostAction =
	| { readonly emit: JsonValue }
	| { readonly write: JsonValue }
	| { readonly askPermission: JsonValue }
	| { readonly askQuestion: JsonValue }
	| { readonly endTurn: JsonValue }
	| { readonly signInRequired: string }
	| "stop";

/** What the person does in a session, as the recordings write it. A prompt can be only its text. */
export type PersonCommand =
	| "cancel"
	| { readonly prompt: string | ReadonlyArray<PromptContent> }
	| { readonly answerPermission: { readonly request: string; readonly option: string } }
	| { readonly answerQuestion: { readonly question: string; readonly answer: QuestionAnswer } }
	| { readonly changeConfiguration: { readonly option: string; readonly value: ConfigurationOptionValue } };

/** How the host would run the agent. */
export type HostRun = {
	readonly arguments: ReadonlyArray<string>;
	readonly environment: Readonly<Record<string, string>>;
};

/** A session that the host starts or resumes. What is left out is as in a new session. */
export type StartOptions = {
	readonly session: string;
	readonly agent: string;
	readonly folder?: string;
	readonly agentSession?: string;
	readonly plan?: Plan;
	readonly model?: { readonly model: string; readonly effort?: string };
	readonly mode?: string;
	readonly settings?: SettingValues;
};

/** What a plugin does for a line of a listing: it gives the offer, or writes to the agent, or neither. */
export type ListingStep = { readonly offer?: AgentOffer; readonly written: ReadonlyArray<JsonValue> };

/** One entry of the log of the plugin. */
export type LogEntry = { readonly level: LogLevel; readonly text: string };

/** A host that calls one instance of a plugin, as the one of Jade does. */
export type TestHost = {
	readonly detect: (agent: string, settings?: SettingValues) => Effect.Effect<Status, PluginFailed>;

	readonly start: (
		options: StartOptions,
	) => Effect.Effect<HostRun & { readonly actions: ReadonlyArray<HostAction> }, PluginFailed>;

	/** The agent wrote a line. */
	readonly output: (session: string, line: string) => Effect.Effect<ReadonlyArray<HostAction>, PluginFailed>;

	readonly command: (session: string, command: PersonCommand) => Effect.Effect<ReadonlyArray<HostAction>, PluginFailed>;

	/** The process of the agent ended, with its exit code, or without one when a signal ended it. */
	readonly exit: (session: string, code?: number) => Effect.Effect<ReadonlyArray<HostAction>, PluginFailed>;

	readonly listModels: (
		agent: string,
		settings?: SettingValues,
	) => Effect.Effect<HostRun & { readonly input: ReadonlyArray<JsonValue> }, PluginFailed>;

	/** The agent wrote a line during a listing. */
	readonly listingOutput: (agent: string, line: string) => Effect.Effect<ListingStep, PluginFailed>;

	/** Stops the wall clock of the plugin at a time, in milliseconds since the Unix epoch. */
	readonly setTime: (milliseconds: number) => void;

	/** What the plugin logged so far. */
	readonly log: ReadonlyArray<LogEntry>;
};

export type TestHostOptions = {
	/** The programs that the plugin finds and runs. */
	readonly programs?: TestPrograms;
};

/** What stays the same wherever the plugin runs. */
type Surroundings = { log: LogEntry[]; now: () => number; setTime: (milliseconds: number) => void };

/**
 * Runs a plugin in Bun, from its sources. It starts at once, and a debugger stops in the sources.
 *
 * Bun has globals that the runner does not have, and its timers go on between two calls. {@link inRunner} has the engine
 * of the host.
 */
export function inBun(plugin: Plugin, options: TestHostOptions = {}): TestHost {
	const surroundings = makeSurroundings();

	const overrides = Context.make(Clock.Clock, clockAt(surroundings.now)).pipe(
		Context.add(Console.Console, consoleTo(surroundings.log)),
	);

	return makeTestHost(serve(plugin, hostPrograms(options.programs ?? {}), overrides), surroundings);
}

/**
 * Runs the plugin in the folder `plugin` in the runner of Host, which is a component of WebAssembly with QuickJS. The first
 * call for a folder builds its `dist/server.js` with its `tsdown.config.ts`.
 *
 * Bun runs the component, and not wasmtime as in the host. There are no limits of time and of memory.
 */
export const inRunner = Effect.fnUntraced(function* (plugin: string, options: TestHostOptions = {}) {
	const surroundings = makeSurroundings();

	const host = {
		programs: hostPrograms(options.programs ?? {}),
		log: (level: LogLevel, text: string) => void surroundings.log.push({ level, text }),
		now: surroundings.now,
	};

	const server = yield* loadInRunner(plugin, host).pipe(
		Effect.catchDefect((cause) => Effect.fail(new PluginFailed({ cause }))),
	);

	return makeTestHost(server, surroundings);
});

function makeSurroundings(): Surroundings {
	let time: number | undefined;

	return {
		log: [],
		now: () => time ?? Date.now(),
		setTime: (milliseconds) => {
			time = milliseconds;
		},
	};
}

function makeTestHost({ agents, driver }: Server, { log, setTime }: Surroundings): TestHost {
	return {
		detect: (agent, settings) => call(() => agents.detect(agent, settingsOf(settings))),

		start: ({ session, agent, folder = "/project", plan = { entries: [] }, settings, ...rest }) => {
			const start = { session, agent, folder, plan: JSON.stringify(plan), settings: settingsOf(settings), ...rest };

			return Effect.map(
				call(() => driver.start(start)),
				(launch) => ({
					arguments: launch.arguments,
					environment: environmentOf(launch.environment),
					actions: launch.actions.map(describe),
				}),
			);
		},

		output: (session, line) => actionsOf(() => driver.onOutput(session, line)),
		command: (session, command) => actionsOf(() => driver.onCommand(session, commandOf(command))),
		exit: (session, code) => actionsOf(() => driver.onExit(session, code)),

		listModels: (agent, settings) => {
			return Effect.map(
				call(() => driver.listModels(agent, settingsOf(settings))),
				(listing) => ({
					arguments: listing.arguments,
					environment: environmentOf(listing.environment),
					input: linesOf(listing.input),
				}),
			);
		},

		listingOutput: (agent, line) => {
			return Effect.map(
				call(() => driver.onListingOutput(agent, line)),
				(answer): ListingStep => {
					if (answer?.tag === "offer") return { offer: JSON.parse(answer.val), written: [] };

					return { written: answer === undefined ? [] : linesOf(answer.val) };
				},
			);
		},

		setTime,
		log,
	};
}

/** Calls the plugin. An error that it throws and a promise that it rejects are the same to the host. */
function call<Value>(run: () => Answer<Value>): Effect.Effect<Value, PluginFailed> {
	return Effect.tryPromise({ try: async () => run(), catch: (cause) => new PluginFailed({ cause }) });
}

function actionsOf(run: () => Answer<Action[]>): Effect.Effect<ReadonlyArray<HostAction>, PluginFailed> {
	return Effect.map(call(run), (actions) => actions.map(describe));
}

function describe(action: Action): HostAction {
	switch (action.tag) {
		case "emit":
			return { emit: JSON.parse(action.val) };
		case "write":
			return { write: lineOf(action.val) };
		case "ask-permission":
			return { askPermission: JSON.parse(action.val) };
		case "ask-question":
			return { askQuestion: JSON.parse(action.val) };
		case "end-turn":
			return { endTurn: action.val === undefined ? null : JSON.parse(action.val) };
		case "sign-in-required":
			return { signInRequired: action.val };
		case "stop":
			return "stop";
	}
}

function commandOf(command: PersonCommand): Command {
	if (command === "cancel") return { tag: "cancel" };

	if ("prompt" in command) {
		const { prompt } = command;
		const content = Array.isArray(prompt) ? prompt : [{ type: "text", text: prompt }];

		return { tag: "prompt", val: JSON.stringify(content) };
	}

	if ("answerPermission" in command) return { tag: "answer-permission", val: { ...command.answerPermission } };

	if ("answerQuestion" in command) {
		const { question, answer } = command.answerQuestion;

		return { tag: "answer-question", val: { question, answer: JSON.stringify(answer) } };
	}

	const { option, value } = command.changeConfiguration;

	return { tag: "change-configuration", val: { option, value: JSON.stringify(value) } };
}

/** The one message in what a driver writes. */
function lineOf(bytes: Uint8Array): JsonValue {
	const [line, ...others] = linesOf(bytes);

	if (line === undefined || others.length > 0) throw new Error("a driver writes one line for each message");

	return line;
}

function linesOf(bytes: Uint8Array): JsonValue[] {
	const text = new TextDecoder().decode(bytes);

	return text.split("\n").flatMap((line) => (line === "" ? [] : [JSON.parse(line)]));
}

function settingsOf(settings: SettingValues = {}): Setting[] {
	return Object.entries(settings).map(([key, value]) => ({ key, value: settingOf(value) }));
}

function settingOf(value: string | number | boolean): Setting["value"] {
	if (Predicate.isString(value)) return { tag: "text", val: value };

	if (Predicate.isBoolean(value)) return { tag: "boolean", val: value };

	return Number.isSafeInteger(value) ? { tag: "integer", val: BigInt(value) } : { tag: "number", val: value };
}

function environmentOf(variables: Variable[]): Record<string, string> {
	return Object.fromEntries(variables.map(({ name, value }) => [name, value]));
}

/** The clock of Effect with another time of day. What waits for a duration goes on as usual. */
function clockAt(now: () => number): Clock.Clock {
	const live = Context.get(Context.empty(), Clock.Clock);
	const nanoseconds = () => BigInt(Math.floor(now() * 1_000_000));

	return {
		currentTimeMillisUnsafe: now,
		currentTimeMillis: Effect.sync(now),
		currentTimeNanosUnsafe: nanoseconds,
		currentTimeNanos: Effect.sync(nanoseconds),
		monotonicTimeNanosUnsafe: () => live.monotonicTimeNanosUnsafe(),
		monotonicTimeNanos: live.monotonicTimeNanos,
		sleep: (duration) => live.sleep(duration),
	};
}

/** The console of a plugin, which writes to the log as that of the runner does. */
function consoleTo(log: LogEntry[]): Console.Console {
	const writeAt = (level: LogLevel) => {
		return (...values: unknown[]) => void log.push({ level, text: values.map(String).join(" ") });
	};

	return Object.assign(Object.create(globalThis.console), {
		debug: writeAt("debug"),
		trace: writeAt("debug"),
		log: writeAt("information"),
		info: writeAt("information"),
		warn: writeAt("warning"),
		error: writeAt("error"),
	});
}
