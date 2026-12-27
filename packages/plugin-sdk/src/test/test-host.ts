import type {
	AgentOffer,
	ChangesAnswer,
	Comparison,
	Plan,
	ProjectRepositories,
	WorktreeCheck,
} from "../contract/index.ts";
import type { Status } from "../server/generated/jade-host-agents.d.ts";
import type { FileContent } from "../server/generated/jade-host-changes.d.ts";
import type { Action, Command, Setting, Variable } from "../server/generated/jade-host-driver.d.ts";
import type { CheckedWorktree, JsonValue, SettingValues } from "../server/index.ts";
import type { Plugin } from "../server/plugin.ts";
import type { HostChanges } from "../server/serve-changes.ts";
import type { HostWorktrees } from "../server/serve-worktrees.ts";
import type { Answer, Server } from "../server/serve.ts";
import type { TestBackgroundPrograms } from "./background-programs.ts";
import type { TestPrograms } from "./programs.ts";
import type { PersonCommand } from "./recording.ts";
import type { LogLevel, PluginServer } from "./runner.ts";

import { Clock, Console, Context, Effect, Exit, Fiber, Predicate, Schema } from "effect";

import { makeAnswering } from "../server/answering.ts";
import { serveChanges } from "../server/serve-changes.ts";
import { serveWorktrees } from "../server/serve-worktrees.ts";
import { serve } from "../server/serve.ts";
import { hostBackgroundPrograms } from "./background-programs.ts";
import { hostPrograms } from "./programs.ts";
import { loadInRunner } from "./runner.ts";

/** A call of the plugin failed, or its `server.js` did not load. The cause is the error of the plugin. */
export class PluginFailed extends Schema.TaggedError<PluginFailed>()("PluginFailed", { cause: Schema.Defect() }) {
	public override get message(): string {
		return this.cause instanceof Error ? (this.cause.stack ?? this.cause.message) : String(this.cause);
	}
}

/** The plugin said that it has no answer to a question of the host, with this message for the person. */
export class NoAnswer extends Schema.TaggedError<NoAnswer>()("NoAnswer", { problem: Schema.String }) {
	public override get message(): string {
		return this.problem;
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

/** A question about what changed. What is left out is as in a session whose view is open and whose agent edited nothing. */
export type LookOptions = {
	readonly folder: string;
	readonly session?: string;
	readonly comparison?: Comparison;
	readonly edited?: ReadonlyArray<string>;
	readonly files?: boolean;
};

/** A question about one file of a repository. */
export type ReadFileOptions = {
	readonly repository: string;
	readonly path: string;
	readonly oldPath?: string;
	readonly session?: string;
	readonly comparison?: Comparison;
};

/** The change of a file as a client gets it. */
export type FileAnswer = { readonly patch: string } | "binary" | "too-large" | "gone";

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

	/** Asks what changed where a session works, and waits for the answer. */
	readonly look: (options: LookOptions) => Effect.Effect<ChangesAnswer, PluginFailed | NoAnswer>;

	/** Asks for the change of one file, and waits for the answer. */
	readonly readFile: (options: ReadFileOptions) => Effect.Effect<FileAnswer, PluginFailed | NoAnswer>;

	/** Asks for the repositories of the project in a folder, and waits for the answer. */
	readonly listRepositories: (folder: string) => Effect.Effect<ProjectRepositories, PluginFailed | NoAnswer>;

	/** Asks what would be lost with a worktree, and waits for the answer. */
	readonly checkWorktree: (worktree: CheckedWorktree) => Effect.Effect<WorktreeCheck, PluginFailed | NoAnswer>;

	/** Stops the wall clock of the plugin at a time, in milliseconds since the Unix epoch. */
	readonly setTime: (milliseconds: number) => void;

	/** What the plugin logged so far. */
	readonly log: ReadonlyArray<LogEntry>;
};

export type TestHostOptions = {
	/** The programs that the plugin finds and runs. */
	readonly programs?: TestPrograms;

	/** What runs the programs beside the plugin. */
	readonly background?: TestBackgroundPrograms;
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

	const questions = makeQuestions(options.background);

	const answering = makeAnswering(questions.background, overrides);

	const server: PluginServer = {
		...serve(plugin, hostPrograms(options.programs ?? {}), overrides),
		programEvents: answering.programEvents,
		changeEvents: serveChanges(plugin, questions.changes, answering),
		worktreeEvents: serveWorktrees(plugin, questions.worktrees, answering),
	};

	const call: Call = (run) => run(server);

	questions.tellThrough(call);

	return makeTestHost(call, surroundings, questions);
}

/**
 * Runs the plugin in the folder `plugin` in the runner of Host, which is a component of WebAssembly with QuickJS. The first
 * call for a folder builds its `dist/server.js` with its `tsdown.config.ts`.
 *
 * Bun runs the component, and not wasmtime as in the host. There are no limits of time and of memory.
 */
export const inRunner = Effect.fnUntraced(function* (plugin: string, options: TestHostOptions = {}) {
	const surroundings = makeSurroundings();

	const questions = makeQuestions(options.background);

	const host = {
		programs: hostPrograms(options.programs ?? {}),
		background: questions.background,
		changes: questions.changes,
		worktrees: questions.worktrees,
		log: (level: LogLevel, text: string) => void surroundings.log.push({ level, text }),
		now: surroundings.now,
	};

	const call = yield* loadInRunner(plugin, host).pipe(
		Effect.catchDefect((cause) => Effect.fail(new PluginFailed({ cause }))),
	);

	questions.tellThrough(call);

	return makeTestHost(call, surroundings, questions);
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

/** Calls the server side of a plugin. */
type Call = <Value>(run: (server: PluginServer) => Answer<Value>) => Answer<Value>;

function makeTestHost(callPlugin: Call, { log, setTime }: Surroundings, questions: Questions): TestHost {
	/** Calls the plugin. An error that it throws and a promise that it rejects are the same to the host. */
	const call = <Value>(run: (server: PluginServer) => Answer<Value>) => {
		return Effect.tryPromise({ try: async () => callPlugin(run), catch: (cause) => new PluginFailed({ cause }) });
	};

	const actionsOf = (run: (driver: Server["driver"]) => Answer<Action[]>) => {
		return Effect.map(
			call(({ driver }) => run(driver)),
			(actions) => actions.map(describe),
		);
	};

	return {
		detect: (agent, settings) => call(({ agents }) => agents.detect(agent, settingsOf(settings))),

		start: Effect.fnUntraced(function* ({ folder = "/project", plan = { entries: [] }, settings, ...rest }) {
			const start = { folder, plan: JSON.stringify(plan), settings: settingsOf(settings), ...rest };
			const launch = yield* call(({ driver }) => driver.start(start));

			return { ...runOf(launch), actions: launch.actions.map(describe) };
		}),

		output: (session, line) => actionsOf((driver) => driver.onOutput(session, line)),
		command: (session, command) => actionsOf((driver) => driver.onCommand(session, commandOf(command))),
		exit: (session, code) => actionsOf((driver) => driver.onExit(session, code)),

		listModels: Effect.fnUntraced(function* (agent, settings) {
			const listing = yield* call(({ driver }) => driver.listModels(agent, settingsOf(settings)));

			return { ...runOf(listing), input: linesOf(listing.input) };
		}),

		listingOutput: Effect.fnUntraced(function* (agent, line) {
			const answer = yield* call(({ driver }) => driver.onListingOutput(agent, line));

			if (answer?.tag === "offer") return { offer: JSON.parse(answer.val), written: [] };

			return { written: answer === undefined ? [] : linesOf(answer.val) };
		}),

		look: ({ session = "session-1", comparison = "mainBranch", edited = [], files = true, folder }) => {
			return questions.ask((number) => {
				const look = { number, session, folder, comparison, edited: [...edited], files };

				return call(({ changeEvents }) => changeEvents.onLook(look));
			});
		},

		readFile: ({ session = "session-1", comparison = "mainBranch", ...rest }) => {
			return questions.ask((number) => {
				return call(({ changeEvents }) => changeEvents.onFile({ number, session, comparison, ...rest }));
			});
		},

		listRepositories: (folder) => {
			return questions.ask((number) => call(({ worktreeEvents }) => worktreeEvents.onList({ number, folder })));
		},

		checkWorktree: (worktree) => {
			return questions.ask((number) => call(({ worktreeEvents }) => worktreeEvents.onCheck({ number, ...worktree })));
		},

		setTime,
		log,
	};
}

type Questions = ReturnType<typeof makeQuestions>;

/** What the host has for its questions: the programs beside the plugin, and who waits for an answer. */
function makeQuestions(programs: TestBackgroundPrograms = async () => "not-started") {
	const waiting = new Map<number, (answer: Exit.Exit<never, NoAnswer> | { readonly answer: unknown }) => void>();
	let last = 0;
	let callPlugin: Call | undefined;

	const background = hostBackgroundPrograms(programs, (ended) => {
		void callPlugin?.(({ programEvents }) => programEvents.onEnded(ended));
	});

	const settle = (number: number, answer: Exit.Exit<never, NoAnswer> | { readonly answer: unknown }) => {
		waiting.get(number)?.(answer);
		waiting.delete(number);
	};

	const changes: HostChanges = {
		answerLook: (number, answer) => settle(number, { answer: JSON.parse(answer) }),
		answerFile: (number, content) => settle(number, { answer: fileAnswerOf(content, background.take) }),
		fail: (number, problem) => settle(number, Exit.fail(new NoAnswer({ problem }))),
	};

	const worktrees: HostWorktrees = {
		answerList: (number, answer) => settle(number, { answer: JSON.parse(answer) }),
		answerCheck: (number, answer) => settle(number, { answer: JSON.parse(answer) }),
		fail: changes.fail,
	};

	return {
		background,
		changes,
		worktrees,

		/** Says how to call the plugin, which exists only after what it imports. */
		tellThrough: (call: Call) => {
			callPlugin = call;
		},

		/** Asks a question with a number of its own, and waits for the answer to it. */
		ask: <Value>(question: (number: number) => Effect.Effect<void, PluginFailed>) => {
			return Effect.suspend(() => {
				last += 1;

				const number = last;

				const answer = Effect.callback<Value, NoAnswer>((resume) => {
					waiting.set(number, (given) => {
						// The caller knows what the question asks for.
						resume(Exit.isExit(given) ? given : Effect.succeed(given.answer as Value));
					});
				});

				return Effect.flatMap(Effect.forkChild(answer, { startImmediately: true }), (waits) => {
					return Effect.andThen(question(number), Fiber.join(waits));
				});
			});
		},
	};
}

function fileAnswerOf(content: FileContent, take: (program: number) => Uint8Array | undefined): FileAnswer {
	if (content.tag !== "patch") return content.tag;

	return { patch: new TextDecoder().decode(take(content.val)) };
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

function runOf(run: { arguments: string[]; environment: Variable[] }): HostRun {
	return {
		arguments: run.arguments,
		environment: Object.fromEntries(run.environment.map(({ name, value }) => [name, value])),
	};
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
