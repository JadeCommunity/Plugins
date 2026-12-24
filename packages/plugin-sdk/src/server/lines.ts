import { Cause, Effect, Exit, Option, Schema } from "effect";

/** How many different problems of the lines of an agent go to the log, so that a stream of bad lines does not fill it. */
const loggedProblems = 100;

/**
 * Makes the function that reads one line of an agent, which is a message as JSON.
 *
 * It never fails, because an agent changes without the plugin. A line that is not JSON gives nothing. A line that is JSON
 * and does not fit the schema gives nothing either, and a warning goes to the log, once for each problem.
 *
 * `JSON.parse` and the schema run apart, because `Schema.fromJsonString` takes twice the time in the runner, and the
 * lines of a streamed text come by the tens each second.
 */
export function lineReader<Message>(
	schema: Schema.Decoder<Message>,
): (line: string) => Effect.Effect<Option.Option<Message>> {
	const decode = Schema.decodeUnknownExit(schema);
	const problems = new Set<string>();

	return Effect.fnUntraced(function* (line) {
		const value = parse(line);

		if (Option.isNone(value)) return Option.none();

		const message = decode(value.value);

		if (Exit.isSuccess(message)) return Option.some(message.value);

		const problem = Cause.pretty(message.cause);

		if (!problems.has(problem) && problems.size < loggedProblems) {
			problems.add(problem);
			yield* Effect.logWarning(
				"A line of the agent does not fit the schema of its messages, and was ignored.",
				problem,
			);
		}

		return Option.none();
	});
}

function parse(line: string): Option.Option<Schema.Json> {
	try {
		return Option.some(JSON.parse(line));
	} catch {
		return Option.none();
	}
}
