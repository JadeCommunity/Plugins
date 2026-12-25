import type { AgentOffer, ConfigurationOptionValue, Plan, PromptContent, QuestionAnswer } from "../contract/index.ts";
import type { Detection } from "./detection.ts";
import type { Listing } from "./listing.ts";
import type { Programs } from "./programs.ts";
import type { JsonValue, Session } from "./session.ts";
import type { Scope } from "effect";

import { Effect, Option, Schema } from "effect";

import { lineReader } from "./lines.ts";

/** What a driver does on one call of the host. It ends before the host gets the answer, with the fibers that it forked. */
export type Step = Effect.Effect<void, never, Session | Scope.Scope>;

/** A session that starts or resumes. */
export type SessionStart<Settings> = {
	/** The absolute path of the folder where the agent runs. */
	readonly folder: string;

	/** The agent's own identifier of the session, for a session that resumes. */
	readonly agentSession: string | undefined;

	/** The plan that the session showed last (D-0098). It has no entries for a new session. */
	readonly plan: Plan;

	/** The model that the person picked, from those that the driver offered. The agent starts on its own default without it. */
	readonly model: { readonly model: string; readonly effort?: string } | undefined;

	/** The permission mode that the person picked, from those that the driver offered. It must hold before the first turn. */
	readonly mode: string | undefined;

	readonly settings: Settings;
};

/** How the host runs the agent, after the program and the arguments of `plugin.toml`. */
type Run = {
	readonly arguments: ReadonlyArray<string>;

	/** Variables that win over those of `plugin.toml`. Those that the person sets win over them. */
	readonly environment?: Readonly<Record<string, string>>;
};

/** A session of the agent: how the host runs it, and what the driver does on each event. */
export type AgentSession<Message> = Run & {
	/** The agent wrote a message. */
	readonly onMessage: (message: Message) => Step;

	/** The person sent a prompt. The host sends one only when no turn runs, and the driver ends the turn. */
	readonly onPrompt: (content: ReadonlyArray<PromptContent>) => Step;

	/** The person cancelled the turn. The turn goes on until the driver ends it. */
	readonly onCancel: Step;

	/** The person answered a permission request, with the identifier of one of its options. */
	readonly onPermissionAnswer?: (answer: { readonly request: string; readonly option: string }) => Step;

	/** The person answered a question. */
	readonly onQuestionAnswer?: (answer: { readonly question: string; readonly answer: QuestionAnswer }) => Step;

	/** The person changed a configuration option of the session. */
	readonly onConfigurationChange?: (change: {
		readonly option: string;
		readonly value: ConfigurationOptionValue;
	}) => Step;

	/**
	 * The process of the agent ended, with its exit code, or without one when a signal ended it. The host ends a turn that
	 * still runs after it.
	 */
	readonly onExit?: (code: number | undefined) => Step;
};

/** A run of the agent that lists its models and permission modes, before any session exists. */
export type OfferRun<Message> = Run & {
	/** The messages that the host writes to the agent when it starts, each as a line of JSON. */
	readonly messages: ReadonlyArray<JsonValue>;

	/**
	 * Reads a message of the agent. It gives the offer once it has read all of it, which ends the run, and nothing until
	 * then. `Listing.send` asks the agent for more.
	 */
	readonly onMessage: (message: Message) => Effect.Effect<Option.Option<AgentOffer>, never, Listing>;
};

/** What a plugin says about an agent. */
export type AgentDeclaration<Message, Settings> = {
	/** The identifier of the agent in `plugin.toml`. */
	readonly identifier: string;

	/** The schema of a message of the agent, which is one line of its output as JSON. Use `openUnion` for its kinds. */
	readonly message: Schema.Decoder<Message>;

	/** The schema of the settings that `plugin.toml` declares, as a record by their keys. Without it they come as they are. */
	readonly settings?: Schema.Decoder<Settings>;
};

/** What a plugin does for an agent. Each function gets the settings that hold when the host calls it. */
export type AgentFunctions<Message, Settings> = {
	/** Finds out the version of the agent, whether the plugin supports it, and whether the person is signed in. */
	readonly detect: (settings: Settings) => Effect.Effect<Detection, never, Programs>;

	/**
	 * Starts or resumes a session, whose driver translates between the messages of the agent and the session model (D-0080).
	 * It runs before the process of the agent, and what it sends goes out once that runs.
	 *
	 * The state of the session is what this effect makes, such as a `Ref`, and what it returns holds on to it. The scope is
	 * that of the session: it closes after `onExit`.
	 */
	readonly session: (
		start: SessionStart<Settings>,
	) => Effect.Effect<AgentSession<Message>, never, Session | Scope.Scope>;

	/** Starts a listing of the models and the permission modes that the agent offers. */
	readonly offer: (settings: Settings) => Effect.Effect<OfferRun<Message>>;
};

const SettingValues = Schema.Record(Schema.String, Schema.Union([Schema.String, Schema.Number, Schema.Boolean]));

/** The values of the settings, by their keys. */
export type SettingValues = typeof SettingValues.Type;

/** A session whose messages are still lines. */
export type LineSession = {
	readonly events: AgentSession<never>;
	readonly onLine: (line: string) => Step;
};

/** A listing whose messages are still lines. */
export type LineOffer = {
	readonly run: OfferRun<never>;
	readonly onLine: (line: string) => Effect.Effect<Option.Option<AgentOffer>, never, Listing>;
};

/** An agent as the host calls it: its messages are lines, and its settings are not decoded. */
export type Agent = {
	readonly identifier: string;
	readonly detect: (settings: SettingValues) => Effect.Effect<Detection, never, Programs>;
	readonly session: (start: SessionStart<SettingValues>) => Effect.Effect<LineSession, never, Session | Scope.Scope>;
	readonly offer: (settings: SettingValues) => Effect.Effect<LineOffer>;
};

/**
 * Defines an agent that `plugin.toml` declares.
 *
 * The schemas come before the functions, in an argument of their own, so that TypeScript knows the type of a message in
 * every function.
 */
export function make<Message, Settings = SettingValues>(
	declaration: AgentDeclaration<Message, Settings>,
	functions: AgentFunctions<Message, Settings>,
): Agent {
	const { identifier, message } = declaration;

	// Settings is SettingValues when the declaration has no schema.
	const settings = (declaration.settings ?? SettingValues) as Schema.Decoder<Settings>;

	// The host checks each value against plugin.toml, so one that does not fit the schema is a mistake of the plugin.
	const readSettings = (values: SettingValues) => Schema.decodeUnknownEffect(settings)(values).pipe(Effect.orDie);

	const read = lineReader(message);

	return {
		identifier,

		detect: (values) => Effect.flatMap(readSettings(values), functions.detect),

		session: Effect.fnUntraced(function* (start) {
			const events = yield* functions.session({ ...start, settings: yield* readSettings(start.settings) });

			const onLine = (line: string) => {
				return Effect.flatMap(read(line), Option.match({ onNone: () => Effect.void, onSome: events.onMessage }));
			};

			return { events, onLine };
		}),

		offer: Effect.fnUntraced(function* (values) {
			const run = yield* functions.offer(yield* readSettings(values));

			const onLine = (line: string) => {
				return Effect.flatMap(read(line), Option.match({ onNone: () => Effect.succeedNone, onSome: run.onMessage }));
			};

			return { run, onLine };
		}),
	};
}
