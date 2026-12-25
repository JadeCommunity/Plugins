import type { ToolInput } from "../messages.ts";
import type { QuestionOption } from "@jade/plugin-sdk/contract";
import type { JsonValue } from "@jade/plugin-sdk/server";

import { itemsThatFit, whenFits } from "@jade/plugin-sdk/contract";
import { Option, Schema } from "effect";

/** The tool through which Claude Code asks the person questions. */
export const questionTool = "AskUserQuestion";

/** The input of `AskUserQuestion`. */
const readInput = Schema.decodeUnknownOption(
	Schema.Struct({
		questions: Schema.Array(
			Schema.Struct({
				question: Schema.String,
				header: whenFits(Schema.String),
				multiSelect: whenFits(Schema.Boolean),
				options: whenFits(itemsThatFit(Schema.Struct({ label: Schema.String, description: whenFits(Schema.String) }))),
			}),
		),
	}),
);

/** A question in the input of `AskUserQuestion`. */
export type AskedQuestion = {
	readonly text: string;

	/** A word or two about the question. */
	readonly header: string | undefined;

	/** Whether the person can pick more than one option. */
	readonly multiple: boolean;

	/** The identifier of an option is its position. */
	readonly options: ReadonlyArray<QuestionOption>;
};

/** The questions in the input of `AskUserQuestion`. There are none when one of them has no text. */
export function questionsIn(input: ToolInput): ReadonlyArray<AskedQuestion> {
	const { questions } = Option.getOrElse(readInput(input), () => ({ questions: [] }));

	return questions.map(({ question: text, header, multiSelect: multiple = false, options = [] }) => ({
		text,
		header: header || undefined,
		multiple,
		options: options.map(({ label, description }, index) => {
			return { identifier: String(index), label, description: description || undefined };
		}),
	}));
}

/** The input of `AskUserQuestion` with the answer to each question, which is how Claude Code takes them. */
export function withAnswers(
	input: ToolInput,
	questions: ReadonlyArray<AskedQuestion>,
	answers: ReadonlyArray<string | undefined>,
): JsonValue {
	return Object.assign({}, input, {
		answers: Object.fromEntries(questions.map(({ text }, position) => [text, answers[position]])),
	});
}
