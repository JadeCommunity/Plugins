import type { ToolInput } from "../messages.ts";
import type { QuestionOption } from "@jade/plugin-sdk/contract";
import type { JsonValue } from "@jade/plugin-sdk/server";

import { itemsIn, memberOf, textIn } from "./input.ts";

/** The tool through which Claude Code asks the person questions. */
export const questionTool = "AskUserQuestion";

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
	const asked = itemsIn(input, "questions");
	const questions = asked.flatMap(questionOf);

	return questions.length === asked.length ? questions : [];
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

function questionOf(asked: ToolInput): AskedQuestion[] {
	const text = textIn(asked, "question");

	if (text === undefined) return [];

	const options = itemsIn(asked, "options").flatMap((option) => {
		const label = textIn(option, "label");

		return label === undefined ? [] : [{ label, description: textIn(option, "description") || undefined }];
	});

	return [
		{
			text,
			header: textIn(asked, "header") || undefined,
			multiple: memberOf(asked, "multiSelect") === true,
			options: options.map((option, index) => ({ identifier: String(index), ...option })),
		},
	];
}
