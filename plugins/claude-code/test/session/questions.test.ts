import type { QuestionAnswer } from "@jade/plugin-sdk/contract";
import type { JsonValue } from "@jade/plugin-sdk/server";

import { expect } from "bun:test";

import { Effect } from "effect";

import { kindsOf, openTurn, testEverywhere, toolRequest } from "../support.ts";

const input = {
	questions: [
		{
			question: "Which fruit?",
			header: "Fruit",
			multiSelect: true,
			options: [
				{ label: "Apple", description: "Red" },
				{ label: "Pear", description: "" },
				{ label: "Plum", description: "Purple" },
			],
		},
		{ question: "Which drink?", header: "", multiSelect: false, options: [{ label: "Tea" }, { label: "Water" }] },
	],
};

const askBoth = toolRequest("AskUserQuestion", input);

/** What the person does to answer the question at `position` of the request. */
function answerQuestion(position: number, answer: QuestionAnswer) {
	return { answerQuestion: { question: `request-1:${position}`, answer } };
}

/** What Claude Code gets for the request. */
function answered(response: JsonValue) {
	return [
		{
			write: {
				type: "control_response",
				response: { subtype: "success", request_id: "request-1", response },
			},
		},
	];
}

testEverywhere("each question of a call becomes one of the session, and takes a text (D-0147)", (host) => {
	return Effect.gen(function* () {
		const session = yield* openTurn(host);

		expect(yield* session.write(askBoth)).toEqual([
			{
				askQuestion: {
					identifier: "request-1:0",
					title: "Which fruit?",
					detail: "Fruit",
					input: {
						type: "choice",
						multiple: true,
						takesText: true,
						options: [
							{ identifier: "0", label: "Apple", description: "Red" },
							{ identifier: "1", label: "Pear" },
							{ identifier: "2", label: "Plum", description: "Purple" },
						],
					},
					status: "pending",
				},
			},
			{
				askQuestion: {
					identifier: "request-1:1",
					title: "Which drink?",
					input: {
						type: "choice",
						multiple: false,
						takesText: true,
						options: [
							{ identifier: "0", label: "Tea" },
							{ identifier: "1", label: "Water" },
						],
					},
					status: "pending",
				},
			},
		]);
	});
});

testEverywhere("Claude Code gets the answers together, with what the person wrote after what they picked", (host) => {
	return Effect.gen(function* () {
		const session = yield* openTurn(host);

		yield* session.write(askBoth);

		const second = answerQuestion(1, { type: "choice", options: [], text: "Coffee, but only before noon" });
		const first = answerQuestion(0, { type: "choice", options: ["0", "2"], text: "Fig" });

		expect(yield* session.command(second)).toEqual([]);
		expect(yield* session.command(first)).toEqual(
			answered({
				behavior: "allow",
				updatedInput: {
					...input,
					answers: { "Which fruit?": "Apple, Plum, Fig", "Which drink?": "Coffee, but only before noon" },
				},
			}),
		);
		expect(yield* session.command(first)).toEqual([]);
	});
});

testEverywhere("a question that the person dismisses refuses the whole call", (host) => {
	return Effect.gen(function* () {
		const session = yield* openTurn(host);

		yield* session.write(askBoth);
		yield* session.command(answerQuestion(0, { type: "choice", options: ["1"] }));

		expect(yield* session.command(answerQuestion(1, { type: "dismissed" }))).toEqual(
			answered({ behavior: "deny", message: "The person dismissed the question." }),
		);
		expect(yield* session.command(answerQuestion(1, { type: "choice", options: ["1"] }))).toEqual([]);
	});
});

testEverywhere("an answer that fits no question or no option leaves the call waiting", (host) => {
	return Effect.gen(function* () {
		const session = yield* openTurn(host);

		yield* session.write(askBoth);

		const choice: QuestionAnswer = { type: "choice", options: ["0"] };

		for (const answer of [
			answerQuestion(2, choice),
			answerQuestion(0, { type: "choice", options: ["9"] }),
			answerQuestion(0, { type: "choice", options: [""] }),
			{ answerQuestion: { question: "request-1:", answer: choice } },
			{ answerQuestion: { question: "request-2:0", answer: choice } },
			{ answerQuestion: { question: "request-1", answer: choice } },
		])
			expect(yield* session.command(answer)).toEqual([]);
	});
});

testEverywhere("a call without questions asks for permission, as any other tool", (host) => {
	return Effect.gen(function* () {
		const session = yield* openTurn(host);

		expect(kindsOf(yield* session.write(toolRequest("AskUserQuestion", { questions: [] })))).toEqual(["askPermission"]);
	});
});
