import type { AgentOffer } from "../contract/index.ts";
import type { Agent, LineOffer, LineSession, SettingValues, Step } from "./agent.ts";
import type { Detection } from "./detection.ts";
import type { Status } from "./generated/jade-host-agents.d.ts";
import type {
	Action,
	Command,
	Launch,
	ListingAnswer,
	Listing as ListingRun,
	SessionStart,
	Setting,
	Variable,
} from "./generated/jade-host-driver.d.ts";
import type { Plugin } from "./plugin.ts";
import type { HostPrograms } from "./programs.ts";
import type { JsonValue } from "./session.ts";

import { Cause, Context, Effect, Exit, Logger, Option, Schema, Scope } from "effect";

import { ConfigurationOptionValue, Plan, PromptContent, QuestionAnswer } from "../contract/index.ts";
import { SignIn, Support } from "./detection.ts";
import { Listing } from "./listing.ts";
import { pluginLogger } from "./log.ts";
import { makePrograms, Programs } from "./programs.ts";
import { Session } from "./session.ts";

/** An answer for the host. The runner takes a promise too, for a call that waits. */
export type Answer<Value> = Value | Promise<Value>;

/** What a `server.js` exports, as the README of `jade-runner` in Host says. */
export type Server = {
	readonly agents: {
		detect(agent: string, settings: Setting[]): Answer<Status>;
	};

	readonly driver: {
		start(session: SessionStart): Answer<Launch>;
		onOutput(session: string, line: string): Answer<Action[]>;
		onCommand(session: string, command: Command): Answer<Action[]>;
		onExit(session: string, code: number | undefined): Answer<Action[]>;
		listModels(agent: string, settings: Setting[]): Answer<ListingRun>;
		onListingOutput(agent: string, line: string): Answer<ListingAnswer | undefined>;
	};
};

/** A session between its start and its exit. */
type OpenSession = LineSession & {
	/** What the driver asked of the host since the last answer. */
	readonly actions: Action[];

	/** What the driver runs with: the session and its scope. */
	readonly context: Context.Context<Session | Scope.Scope>;

	readonly scope: Scope.Closeable;
};

const encoder = new TextEncoder();

/**
 * Makes the functions that the host calls out of a plugin.
 *
 * It holds the sessions of the instance. The host makes a new instance after a call that passed a limit, and then ends
 * the sessions of the one before.
 */
export function serve(plugin: Plugin, host: HostPrograms, overrides: Context.Context<never> = Context.empty()): Server {
	const loggers = Context.make(Logger.CurrentLoggers, new Set([pluginLogger]));
	const programs = Context.make(Programs, makePrograms(host));
	const answer = makeAnswer(Context.mergeAll(loggers, programs, overrides));

	const sessions = new Map<string, OpenSession>();
	const offers = new Map<string, LineOffer>();

	const start = Effect.fnUntraced(function* (record: SessionStart) {
		const agent = agentOf(plugin, record.agent);

		yield* close(sessions, record.session);

		const actions: Action[] = [];
		const scope = yield* Scope.make();
		const session = makeSession(record.session, actions);
		const context = Context.make(Session, session).pipe(Context.add(Scope.Scope, scope));

		const opened = yield* agent
			.session({
				folder: record.folder,
				agentSession: record.agentSession,
				plan: yield* readJson(Plan, record.plan),
				model: record.model,
				mode: record.mode,
				settings: settingValues(record.settings),
			})
			.pipe(
				Effect.awaitAllChildren,
				Effect.provideContext(context),
				Effect.onError((cause) => Scope.close(scope, Exit.failCause(cause))),
			);

		sessions.set(record.session, { ...opened, actions, context, scope });

		return {
			arguments: [...opened.events.arguments],
			environment: variables(opened.events.environment),
			actions: actions.splice(0),
		};
	});

	/** Runs a step of a session, and gives what the driver asked of the host. A step that fails gives nothing of it. */
	const step = Effect.fnUntraced(function* (identifier: string, take: (session: OpenSession) => Step) {
		const session = sessions.get(identifier);

		if (session === undefined) {
			yield* Effect.logWarning(`The host called the driver for the session ${identifier}, which is not open.`);

			return [];
		}

		yield* take(session).pipe(
			Effect.awaitAllChildren,
			Effect.provideContext(session.context),
			Effect.onError(() => Effect.sync(() => session.actions.splice(0))),
		);

		return session.actions.splice(0);
	});

	return {
		agents: {
			detect: (agent, settings) => {
				return answer(
					Effect.suspend(() => agentOf(plugin, agent).detect(settingValues(settings))).pipe(Effect.map(statusOf)),
				);
			},
		},

		driver: {
			start: (record) => answer(start(record)),

			onOutput: (session, line) => answer(step(session, ({ onLine }) => onLine(line))),

			onCommand: (session, command) => answer(step(session, ({ events }) => runCommand(events, command))),

			onExit: (session, code) => {
				return answer(
					step(session, ({ events, scope }) => {
						sessions.delete(session);

						return Effect.ensuring(events.onExit?.(code) ?? Effect.void, Scope.close(scope, Exit.void));
					}),
				);
			},

			listModels: (agent, settings) => {
				return answer(
					Effect.gen(function* () {
						const offer = yield* agentOf(plugin, agent).offer(settingValues(settings));

						offers.set(agent, offer);

						return {
							arguments: [...offer.run.arguments],
							environment: variables(offer.run.environment),
							input: linesOf(offer.run.messages),
						};
					}),
				);
			},

			onListingOutput: (agent, line) => {
				return answer(
					Effect.suspend(() => {
						const written: JsonValue[] = [];
						const send = (message: JsonValue) => Effect.sync(() => void written.push(message));

						return (offers.get(agent)?.onLine(line) ?? Effect.succeedNone).pipe(
							Effect.provideService(Listing, Listing.of({ send })),
							Effect.map((offer) => listingAnswerOf(offer, written)),
						);
					}),
				);
			},
		},
	};
}

/** Makes the function that runs an effect for the host. It answers at once when the effect waits for nothing. */
function makeAnswer(context: Context.Context<Programs>) {
	const run = Effect.runForkWith(context);

	return <Value>(effect: Effect.Effect<Value, never, Programs>): Answer<Value> => {
		const fiber = run(effect);
		const exit = fiber.pollUnsafe();

		if (exit !== undefined) return valueOf(exit);

		return new Promise((resolve, reject) => {
			fiber.addObserver((later) => {
				if (Exit.isSuccess(later)) return resolve(later.value);

				reject(Cause.squash(later.cause));
			});
		});
	};
}

/** The value of an exit. A failure throws the error itself, so that the host logs its message and its stack. */
function valueOf<Value>(exit: Exit.Exit<Value>): Value {
	if (Exit.isSuccess(exit)) return exit.value;

	throw Cause.squash(exit.cause);
}

function agentOf(plugin: Plugin, identifier: string): Agent {
	const agent = plugin.agents.get(identifier);

	if (agent === undefined)
		throw new Error(`plugin.toml declares the agent ${identifier}, and the plugin does not define it`);

	return agent;
}

/** Closes a session that the host starts again without having told its exit. */
function close(sessions: Map<string, OpenSession>, identifier: string): Effect.Effect<void> {
	const session = sessions.get(identifier);

	if (session === undefined) return Effect.void;

	sessions.delete(identifier);

	return Scope.close(session.scope, Exit.void);
}

function makeSession(identifier: string, actions: Action[]): Session["Service"] {
	const ask = (action: () => Action) => {
		return Effect.sync(() => {
			actions.push(action());
		});
	};

	return {
		identifier,
		publish: (update) => ask(() => ({ tag: "emit", val: JSON.stringify({ ...update, session: identifier }) })),
		send: (message) => ask(() => ({ tag: "write", val: encoder.encode(lineOf(message)) })),
		askPermission: (request) => {
			return ask(() => ({ tag: "ask-permission", val: JSON.stringify({ ...request, status: "pending" }) }));
		},
		askQuestion: (question) => {
			return ask(() => ({ tag: "ask-question", val: JSON.stringify({ ...question, status: "pending" }) }));
		},
		endTurn: (reason) => ask(() => ({ tag: "end-turn", val: reason && JSON.stringify(reason) })),
		requireSignIn: (hint) => ask(() => ({ tag: "sign-in-required", val: hint })),
		stop: ask(() => ({ tag: "stop" })),
	};
}

/** Gives a command of the person to the function of the driver that takes it. */
function runCommand(events: LineSession["events"], command: Command): Step {
	switch (command.tag) {
		case "prompt":
			return Effect.flatMap(readJson(Schema.Array(PromptContent), command.val), events.onPrompt);
		case "cancel":
			return events.onCancel;
		case "answer-permission":
			return events.onPermissionAnswer?.(command.val) ?? withoutHandler("onPermissionAnswer");
		case "answer-question":
			return Effect.flatMap(readJson(QuestionAnswer, command.val.answer), (answer) => {
				return (
					events.onQuestionAnswer?.({ question: command.val.question, answer }) ?? withoutHandler("onQuestionAnswer")
				);
			});
		case "change-configuration":
			return Effect.flatMap(readJson(ConfigurationOptionValue, command.val.value), (value) => {
				return (
					events.onConfigurationChange?.({ option: command.val.option, value }) ??
					withoutHandler("onConfigurationChange")
				);
			});
	}
}

function withoutHandler(name: string): Effect.Effect<void> {
	return Effect.logWarning(`The driver has no ${name}, so what the person did had no effect.`);
}

/** Reads a value that the host gave as JSON. One that does not fit is a mistake of the host or of the SDK. */
function readJson<Value>(schema: Schema.Decoder<Value>, json: string): Effect.Effect<Value> {
	return Schema.decodeUnknownEffect(schema)(JSON.parse(json)).pipe(Effect.orDie);
}

function lineOf(message: JsonValue): string {
	return `${JSON.stringify(message)}\n`;
}

/** The settings by their keys. An integer comes as a number, which is exact up to 2^53. */
function settingValues(settings: Setting[]): SettingValues {
	return Object.fromEntries(
		settings.map(({ key, value }) => [key, value.tag === "integer" ? Number(value.val) : value.val]),
	);
}

function variables(environment: Readonly<Record<string, string>> = {}): Variable[] {
	return Object.entries(environment).map(([name, value]) => ({ name, value }));
}

function linesOf(messages: ReadonlyArray<JsonValue>): Uint8Array {
	return encoder.encode(messages.map(lineOf).join(""));
}

function listingAnswerOf(
	offer: Option.Option<AgentOffer>,
	written: ReadonlyArray<JsonValue>,
): ListingAnswer | undefined {
	if (Option.isSome(offer)) return { tag: "offer", val: JSON.stringify(offer.value) };

	return written.length === 0 ? undefined : { tag: "write", val: linesOf(written) };
}

function statusOf({ version, signIn, support }: Detection): Status {
	return { version, signIn: signInOf(signIn), support: supportOf(support) };
}

function signInOf(signIn: SignIn): Status["signIn"] {
	return SignIn.$match(signIn, {
		Unknown: () => ({ tag: "unknown" }) as const,
		SignedIn: () => ({ tag: "signed-in" }) as const,
		Required: ({ hint }) => ({ tag: "required", val: hint }) as const,
	});
}

function supportOf(support: Support): Status["support"] {
	return Support.$match(support, {
		Supported: () => ({ tag: "supported" }) as const,
		Unsupported: ({ hint }) => ({ tag: "unsupported", val: hint }) as const,
	});
}
