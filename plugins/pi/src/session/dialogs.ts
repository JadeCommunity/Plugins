import type { MessageOf } from "../messages.ts";
import type { Question, QuestionAnswer } from "@jade/plugin-sdk/contract";
import type { JsonValue } from "@jade/plugin-sdk/server";

import { Session } from "@jade/plugin-sdk/server";
import { Context, Effect, Layer } from "effect";

type DialogRequest = MessageOf<"extension_ui_request">;

type Response = Readonly<Record<string, JsonValue>>;

/** A dialog as the person sees it, and how an answer goes back to Pi. */
type Dialog = {
	readonly question: Pick<Question, "input" | "detail">;

	/** The members of the response to Pi, or nothing for an answer that does not fit the dialog. */
	readonly respond: (answer: QuestionAnswer) => Response | undefined;
};

/** The dialogs that extensions of Pi open. Each one becomes a question, and waits for the person. */
export class Dialogs extends Context.Service<
	Dialogs,
	{
		/**
		 * Asks the person what an extension asks. The other requests of extensions, such as notifications and widgets, wait
		 * for no answer, and nothing in the session model shows them.
		 */
		readonly ask: (request: DialogRequest) => Effect.Effect<void>;

		/** Gives Pi the answer of the person. A dismissal, or an answer that does not fit, cancels the dialog. */
		readonly answer: (given: { readonly question: string; readonly answer: QuestionAnswer }) => Effect.Effect<void>;

		/** Cancels every dialog, so that no extension holds the run that the person cancels. */
		readonly cancel: Effect.Effect<void>;
	}
>()("@jade/pi/session/Dialogs") {
	public static readonly layer = Layer.effect(
		Dialogs,
		Effect.gen(function* () {
			const session = yield* Session;
			const open = new Map<string, Dialog>();

			/** Answers a dialog. Without a response, it is cancelled. */
			const respond = (identifier: string, response: Response = { cancelled: true }) => {
				open.delete(identifier);

				return session.send({ type: "extension_ui_response", id: identifier, ...response });
			};

			return Dialogs.of({
				ask: Effect.fnUntraced(function* (request) {
					const dialog = dialogOf(request);

					if (dialog === undefined) return;

					open.set(request.id, dialog);
					yield* session.askQuestion({ identifier: request.id, title: request.title ?? "", ...dialog.question });
				}),

				answer: Effect.fnUntraced(function* ({ question, answer }) {
					const dialog = open.get(question);

					if (dialog !== undefined) yield* respond(question, dialog.respond(answer));
				}),

				cancel: Effect.suspend(() => {
					return Effect.forEach([...open.keys()].toSorted(), (identifier) => respond(identifier), { discard: true });
				}),
			});
		}),
	);
}

function dialogOf(request: DialogRequest): Dialog | undefined {
	switch (request.method) {
		case "select":
			return selection(request.options ?? []);
		case "confirm":
			return {
				question: { input: { type: "confirmation" }, detail: request.message ?? undefined },
				respond: (answer) => (answer.type === "confirmation" ? { confirmed: answer.confirmed } : undefined),
			};
		case "input":
			return textField({ multiline: false, placeholder: request.placeholder ?? undefined });
		case "editor":
			return textField({ multiline: true, initialText: request.prefill ?? undefined });
		default:
			return undefined;
	}
}

/**
 * A choice of one option. Pi gives the text of each option, and the identifier in the question is its position. An
 * extension expects one of its options, so the person cannot answer in other words (D-0147).
 */
function selection(labels: ReadonlyArray<string>): Dialog {
	const options = labels.map((label, index) => ({ identifier: String(index), label }));

	return {
		question: { input: { type: "choice", options, multiple: false } },
		respond: (answer) => {
			if (answer.type !== "choice") return undefined;

			const picked = options.find((option) => option.identifier === answer.options[0]);

			return picked && { value: picked.label };
		},
	};
}

function textField(field: Omit<Extract<Question["input"], { type: "text" }>, "type">): Dialog {
	return {
		question: { input: { type: "text", ...field } },
		respond: (answer) => (answer.type === "text" ? { value: answer.text } : undefined),
	};
}
