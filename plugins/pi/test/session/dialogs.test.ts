import { expect, test } from "bun:test";

import { openSession } from "../support.ts";

function request(identifier: string, method: string) {
	return { type: "extension_ui_request", id: identifier, method, title: "Sure?", options: ["Red", "Green"] };
}

test("an answer that does not fit the dialog, or a dismissal, cancels it", async () => {
	const { command, receive } = await openSession();

	const answers = [
		{ method: "select", answer: { type: "choice", options: ["7"] } },
		{ method: "select", answer: { type: "choice", options: [], text: "Blue" } },
		{ method: "confirm", answer: { type: "text", text: "yes" } },
		{ method: "input", answer: { type: "dismissed" } },
	] as const;

	for (const { method, answer } of answers) {
		await receive(request("dialog-1", method));

		expect(await command({ answerQuestion: { question: "dialog-1", answer } })).toEqual([
			{ write: { type: "extension_ui_response", id: "dialog-1", cancelled: true } },
		]);
	}
});

test("a cancellation also cancels the dialogs that wait", async () => {
	const { command, receive } = await openSession();

	await command({ prompt: "Do it." });
	await receive(request("dialog-2", "confirm"));
	await receive(request("dialog-1", "select"));

	expect(await command("cancel")).toEqual([
		{ write: { type: "extension_ui_response", id: "dialog-1", cancelled: true } },
		{ write: { type: "extension_ui_response", id: "dialog-2", cancelled: true } },
		{ write: { id: "jade-6", type: "abort" } },
	]);
});

test("an answer to a question that nobody asked gives no action", async () => {
	const { command } = await openSession();
	const answer = { type: "confirmation", confirmed: true } as const;

	expect(await command({ answerQuestion: { question: "unknown", answer } })).toEqual([]);
});

test("the notifications and the widgets of an extension give no action", async () => {
	const { receive } = await openSession();

	for (const method of ["notify", "setStatus", "setWidget", "setTitle", "set_editor_text"])
		expect(await receive(request("dialog-1", method))).toEqual([]);
});
