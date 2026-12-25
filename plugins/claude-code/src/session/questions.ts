import type { ToolInput, ToolRequest } from "../messages.ts";
import type { AskedQuestion } from "../tools/questions.ts";
import type { QuestionAnswer } from "@jade/plugin-sdk/contract";

import { Session } from "@jade/plugin-sdk/server";
import { Context, Effect, Layer } from "effect";

import { allow, deny } from "../requests.ts";
import { questionsIn, questionTool, withAnswers } from "../tools/questions.ts";

/** A call of `AskUserQuestion`. Claude Code takes the answers of all its questions together. */
type PendingCall = {
	readonly input: ToolInput;
	readonly questions: ReadonlyArray<AskedQuestion>;

	/** The answer to each question that has one, at the position of the question. */
	readonly answers: ReadonlyArray<string | undefined>;
};

/** The questions of Claude Code. Each one waits for the person. */
export class Questions extends Context.Service<
	Questions,
	{
		/** Asks the person the questions of a request, and says whether it has any. */
		readonly ask: (request: string, tool: ToolRequest) => Effect.Effect<boolean>;

		/** Takes the answer of the person. Claude Code gets the answers once every question of the call has one. */
		readonly answer: (given: { readonly question: string; readonly answer: QuestionAnswer }) => Effect.Effect<void>;

		/** Forgets the questions of the turn. The host cancels them. */
		readonly close: Effect.Effect<void>;
	}
>()("@jade/claude-code/session/Questions") {
	public static readonly layer = Layer.effect(
		Questions,
		Effect.gen(function* () {
			const session = yield* Session;
			const pending = new Map<string, PendingCall>();

			return Questions.of({
				ask: Effect.fnUntraced(function* (request, { tool_name: name, input = null }) {
					const questions = name === questionTool ? questionsIn(input) : [];

					for (const [position, { text, header, multiple, options }] of questions.entries()) {
						yield* session.askQuestion({
							identifier: identifierOf(request, position),
							title: text,
							detail: header,
							// Claude Code tells the model that the person can always answer in their own words (D-0147).
							input: { type: "choice", options, multiple, takesText: true },
						});
					}

					if (questions.length === 0) return false;

					pending.set(request, { input, questions, answers: questions.map(() => undefined) });

					return true;
				}),

				answer: Effect.fnUntraced(function* (given) {
					const request = given.question.slice(0, given.question.lastIndexOf(":"));
					const call = pending.get(request);

					if (call === undefined) return;

					const position = call.questions.findIndex((_, index) => identifierOf(request, index) === given.question);
					const question = call.questions[position];

					if (question === undefined) return;

					if (given.answer.type === "dismissed") {
						pending.delete(request);

						return yield* session.send(deny(request, "The person dismissed the question."));
					}

					const text = answerText(given.answer, question);

					if (text === undefined) return;

					const answers = call.answers.with(position, text);

					pending.set(request, { ...call, answers });

					if (answers.includes(undefined)) return;

					pending.delete(request);
					yield* session.send(allow(request, withAnswers(call.input, call.questions, answers)));
				}),

				close: Effect.sync(() => pending.clear()),
			});
		}),
	);
}

function identifierOf(request: string, position: number): string {
	return `${request}:${position}`;
}

/** An answer as Claude Code takes it: the labels that the person picked and the text that they wrote, with commas. */
function answerText(answer: QuestionAnswer, question: AskedQuestion): string | undefined {
	switch (answer.type) {
		case "choice": {
			const labels = answer.options.map((picked) => {
				return question.options.find(({ identifier }) => identifier === picked)?.label;
			});

			const parts = answer.text == null ? labels : [...labels, answer.text];

			return parts.includes(undefined) ? undefined : parts.join(", ");
		}
		case "text":
			return answer.text;
		case "confirmation":
			return answer.confirmed ? "Yes" : "No";
		default:
			return undefined;
	}
}
