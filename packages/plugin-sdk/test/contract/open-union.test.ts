import { expect, test } from "bun:test";

import { Schema } from "effect";

import { openEnumeration, openUnion } from "../../src/contract/open-union.ts";

const Event = openUnion("type", {
	text: { delta: Schema.String },
	end: { reason: Schema.optionalKey(Schema.String) },
});

const Status = openEnumeration(["pending", "done"]);

const decodeEvent = Schema.decodeUnknownSync(Event);

test("a record of a known kind keeps its members, without the ones that the schema does not name", () => {
	expect(decodeEvent({ type: "text", delta: "hello", index: 0 })).toEqual({ type: "text", delta: "hello" });
	expect(decodeEvent({ type: "end" })).toEqual({ type: "end" });
});

test("a record of a kind that is not known never fails, whatever it holds", () => {
	expect(decodeEvent({ type: "audio", delta: 4 })).toEqual({ type: "unrecognized" });

	// The names of the members of every object are kinds like any other.
	expect(decodeEvent({ type: "constructor" })).toEqual({ type: "unrecognized" });
});

test("a record of a known kind whose members do not fit fails, and the error names the kind and the member", () => {
	expect(() => decodeEvent({ type: "text", delta: 4 })).toThrow('["delta"]\nthe members of the kind text do not fit');
});

test("what is not a record with a kind fails", () => {
	for (const value of [{}, { type: 4 }, "text", null, []]) expect(() => decodeEvent(value)).toThrow();
});

test("the kind tells the members of a record apart in the types", () => {
	const describe = (event: typeof Event.Type): string => {
		switch (event.type) {
			case "text":
				return event.delta;
			case "end":
				return event.reason ?? "no reason";
			case "unrecognized":
				return "a later kind";
		}
	};

	expect(["text", "end", "audio"].map((type) => describe(decodeEvent({ type, delta: "hello" })))).toEqual([
		"hello",
		"no reason",
		"a later kind",
	]);
});

test("a text that an enumeration does not know keeps its value, and a misspelled one does not compile", () => {
	const later: typeof Status.Type = Schema.decodeUnknownSync(Status)("paused");

	// @ts-expect-error A plugin can only write a value that it knows.
	const misspelled: typeof Status.Type = "pendign";

	expect(String(later)).toBe("paused");
	expect(String(misspelled)).toBe("pendign");
});
