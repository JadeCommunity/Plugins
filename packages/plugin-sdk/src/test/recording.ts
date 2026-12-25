import type { AgentOffer } from "../contract/index.ts";
import type { JsonValue } from "../server/index.ts";
import type { HostAction, HostRun, TestHost } from "./test-host.ts";

import { basename } from "node:path";

import { Effect, Predicate, Schema } from "effect";

import { ConfigurationOptionValue, Plan, PromptContent, QuestionAnswer } from "../contract/index.ts";

const Expected = Schema.optionalKey(Schema.Json);

const PersonCommand = Schema.Union([
	Schema.Literal("cancel"),
	Schema.Struct({ prompt: Schema.Union([Schema.String, Schema.Array(PromptContent)]) }),
	Schema.Struct({ answerPermission: Schema.Struct({ request: Schema.String, option: Schema.String }) }),
	Schema.Struct({ answerQuestion: Schema.Struct({ question: Schema.String, answer: QuestionAnswer }) }),
	Schema.Struct({ changeConfiguration: Schema.Struct({ option: Schema.String, value: ConfigurationOptionValue }) }),
]);

/** What the person does in a session. A prompt can be only its text. */
export type PersonCommand = typeof PersonCommand.Type;

const Start = Schema.Struct({
	session: Schema.String,
	agentSession: Schema.optionalKey(Schema.NullOr(Schema.String)),
	plan: Schema.optionalKey(Plan),
	model: Schema.optionalKey(Schema.Struct({ model: Schema.String, effort: Schema.optionalKey(Schema.String) })),
	mode: Schema.optionalKey(Schema.String),

	/** The time when the session starts, in milliseconds since the Unix epoch. */
	run: Schema.optionalKey(Schema.Number),
});

const Step = Schema.Union([
	Schema.Struct({ start: Start, expect: Expected }),
	Schema.Struct({ listing: Schema.Struct({}), expect: Expected }),
	Schema.Struct({
		output: Schema.Json,

		/** The time when the agent wrote it, in milliseconds since the Unix epoch. */
		time: Schema.optionalKey(Schema.Number),

		expect: Expected,
	}),
	Schema.Struct({ command: PersonCommand, expect: Expected }),
	Schema.Struct({ exit: Schema.NullOr(Schema.Number), expect: Expected }),
	Schema.Struct({ input: Schema.Json }),
]);

/** One line of a recording. */
export type Step = typeof Step.Type;

/**
 * A session of an agent, written down as JSON Lines. Each line is a step:
 *
 * - `start` starts the session, with what `session` of the plugin gets. `run` sets the clock.
 * - `listing` starts a listing of the models instead.
 * - `output` is what the agent wrote. A string is a line as it came, and any other value is the JSON of a line. `time` sets
 *   the clock before it.
 * - `command` is what the person did.
 * - `exit` is the exit code of the agent, or null when a signal ended it.
 * - `input` is a message that the agent took when the session was recorded.
 *
 * `expect` of a step is what the plugin gives the host for it.
 */
export type Recording = { readonly name: string; readonly steps: ReadonlyArray<Step> };

/** What the plugin did on a step of a recording. */
export type ReplayedStep = {
	/** The number of the line in the recording, from 1. */
	readonly line: number;

	readonly step: Step;

	/** What the plugin gave the host, as `expect` writes it. A step `input` has none. */
	readonly actual?: Outcome;

	/** What a driver asked of the host. */
	readonly actions: ReadonlyArray<HostAction>;
};

/**
 * What a plugin gives the host for a step: a run of the agent or actions, and in a listing an offer, what it writes to the
 * agent, or null for neither.
 */
export type Outcome =
	| {
			readonly arguments: ReadonlyArray<string>;
			readonly environment?: HostRun["environment"];
			readonly actions?: ReadonlyArray<HostAction>;
			readonly input?: ReadonlyArray<JsonValue>;
	  }
	| ReadonlyArray<HostAction>
	| AgentOffer
	| { readonly write: ReadonlyArray<JsonValue> }
	| null;

/** A line of a recording is no step. */
export class RecordingInvalid extends Schema.TaggedError<RecordingInvalid>()("RecordingInvalid", {
	recording: Schema.String,
	line: Schema.Number,
	problem: Schema.String,
}) {
	public override get message(): string {
		return `${this.recording}, line ${this.line}: ${this.problem}`;
	}
}

/** Reads the recording in the file `path`. */
export const read = Effect.fnUntraced(function* (path: string) {
	const name = basename(path, ".jsonl");
	const text = yield* Effect.promise(() => Bun.file(path).text());

	const steps = yield* Effect.forEach(text.trimEnd().split("\n"), (line, index) => {
		return Schema.decodeUnknownEffect(Schema.fromJsonString(Step))(line).pipe(
			Effect.mapError(({ message }) => new RecordingInvalid({ recording: name, line: index + 1, problem: message })),
		);
	});

	const recording: Recording = { name, steps };

	return recording;
});

/** Plays a recording through the plugin of `host`, as a session of `agent` or as a listing of its models. */
export const replay = Effect.fnUntraced(function* (recording: Recording, host: TestHost, agent: string) {
	const replayed: ReplayedStep[] = [];

	let session: string | undefined;

	for (const [index, step] of recording.steps.entries()) {
		if ("start" in step) ({ session } = step.start);

		replayed.push({ line: index + 1, step, ...(yield* play(step, host, agent, session)) });
	}

	return replayed;
});

/** The steps on which the plugin did something else than the recording expects. */
export function differences(replayed: ReadonlyArray<ReplayedStep>) {
	return replayed.flatMap(({ line, step, actual }) => {
		if ("input" in step || Bun.deepEquals(actual, step.expect)) return [];

		return [{ line, expected: step.expect, actual }];
	});
}

/**
 * Writes what the plugin did into `expect` of each step that differs, in the recording in the file `path`, and gives
 * their lines. The other lines stay as they are.
 *
 * It takes whatever the plugin did, also what is wrong, so read the difference before you commit it.
 */
export const writeExpected = Effect.fnUntraced(function* (path: string, replayed: ReadonlyArray<ReplayedStep>) {
	const text = yield* Effect.promise(() => Bun.file(path).text());
	const lines = text.trimEnd().split("\n");
	const changed = differences(replayed);

	for (const { line, actual } of changed)
		lines[line - 1] = JSON.stringify({ ...JSON.parse(lines[line - 1] ?? "{}"), expect: actual });

	yield* Effect.promise(() => Bun.write(path, `${lines.join("\n")}\n`));

	return changed.map(({ line }) => line);
});

/** The messages that the plugin sent to the agent, in order. */
export function sent(replayed: ReadonlyArray<ReplayedStep>): JsonValue[] {
	return replayed
		.flatMap(({ actions }) => actions)
		.flatMap((action) => (action !== "stop" && "write" in action ? [action.write] : []));
}

/** The messages that the agent took when the session was recorded, in order. */
export function taken(recording: Recording): JsonValue[] {
	return recording.steps.flatMap((step) => ("input" in step ? [step.input] : []));
}

/** Plays one step. Without a `session`, the agent runs for a listing. */
const play = Effect.fnUntraced(function* (step: Step, host: TestHost, agent: string, session: string | undefined) {
	if ("input" in step) return { actions: [] };

	if ("output" in step && step.time !== undefined) host.setTime(step.time);

	if ("listing" in step) {
		const { input, ...run } = yield* host.listModels(agent);

		return { actual: { ...outcomeOf(run), input }, actions: [] };
	}

	if ("start" in step) {
		const { run: time, agentSession, ...start } = step.start;

		if (time !== undefined) host.setTime(time);

		const { actions, ...run } = yield* host.start({ ...start, agent, agentSession: agentSession ?? undefined });

		return { actual: { ...outcomeOf(run), actions }, actions };
	}

	if (session === undefined) {
		if (!("output" in step)) return yield* Effect.die(new Error("a listing has only the output of the agent"));

		const { offer, written } = yield* host.listingOutput(agent, lineOf(step.output));

		return { actual: offer ?? (written.length > 0 ? { write: written } : null), actions: [] };
	}

	const actions = yield* actionsFor(step, host, session);

	return { actual: actions, actions };
});

function actionsFor(
	step: Exclude<Step, { start: unknown } | { listing: unknown } | { input: unknown }>,
	host: TestHost,
	session: string,
) {
	if ("output" in step) return host.output(session, lineOf(step.output));

	if ("command" in step) return host.command(session, step.command);

	return host.exit(session, step.exit ?? undefined);
}

function lineOf(output: JsonValue): string {
	return Predicate.isString(output) ? output : JSON.stringify(output);
}

/** A run of the agent as a recording writes it, without an environment that has no variable. */
function outcomeOf({ arguments: parameters, environment }: HostRun) {
	return Object.keys(environment).length === 0 ? { arguments: parameters } : { arguments: parameters, environment };
}
