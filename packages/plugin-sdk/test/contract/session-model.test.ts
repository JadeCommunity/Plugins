import type { SessionUpdate } from "../../src/contract/index.ts";

import { expect, test } from "bun:test";

import { Schema } from "effect";

import { Plan, PromptContent, QuestionAnswer } from "../../src/contract/index.ts";

test("a stored plan can go back to the host as it came, also with a status that a later version adds", () => {
	const stored = { entries: [{ content: "Write the test", priority: "medium", status: "paused", identifier: null }] };
	const { entries } = Schema.decodeUnknownSync(Plan)(stored);
	const update: SessionUpdate = { kind: "session/plan", entries };

	expect(update).toMatchObject({ kind: "session/plan", ...stored });
});

test("an answer of a kind that a later version adds is unrecognized", () => {
	const decode = Schema.decodeUnknownSync(QuestionAnswer);

	expect(decode({ type: "text", text: "blue" })).toEqual({ type: "text", text: "blue" });
	expect(decode({ type: "drawing", strokes: [] })).toEqual({ type: "unrecognized" });
});

test("an image of a prompt keeps its bytes, also with a media type that a later version adds", () => {
	const decode = Schema.decodeUnknownSync(PromptContent);
	const image = { type: "image", mediaType: "image/avif", data: "AAAA" };

	expect(decode(image)).toMatchObject(image);
	expect(() => decode({ type: "image", mediaType: "image/png" })).toThrow("data");
});

test("an update that the host makes, or a member that it fills in, does not compile", () => {
	// @ts-expect-error The host makes the turn, when the driver ends it.
	const turn: SessionUpdate = { kind: "session/turn", state: "idle" };

	// @ts-expect-error The host knows the state of a session.
	const details: SessionUpdate = { kind: "session/details", state: "working" };

	const image: SessionUpdate = {
		kind: "session/messageChunk",
		message: "answer",
		role: "assistant",
		// @ts-expect-error The host keeps the bytes of the images.
		content: { type: "image", image: "image-1" },
	};

	expect([turn.kind, details.kind, image.kind]).toHaveLength(3);
});
