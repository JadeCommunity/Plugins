import { expect, test } from "bun:test";

import { Schema } from "effect";

import { itemsThatFit, maybe, textsOf, whenFits } from "../../src/contract/index.ts";

const read = Schema.decodeUnknownSync(
	Schema.Struct({
		title: maybe(Schema.String),
		count: whenFits(Schema.Number),
		items: whenFits(itemsThatFit(Schema.Struct({ name: Schema.String }))),
	}),
);

test("a member that does not fit counts as missing, and the others stay", () => {
	expect(read({ title: null, count: 2, items: [{ name: "a" }] })).toEqual({
		title: null,
		count: 2,
		items: [{ name: "a" }],
	});

	expect(read({ title: "a", count: "two", items: {} })).toStrictEqual({ title: "a" });
	expect(read({})).toStrictEqual({});
});

test("a list keeps the items that fit, in their order", () => {
	const items = [{ name: "a" }, { name: 5 }, null, "text", { name: "b", more: true }];

	expect(read({ items })).toEqual({ items: [{ name: "a" }, { name: "b" }] });
});

test("a value that promises a member still fails without it", () => {
	expect(() => read({ title: 5 })).toThrow('at ["title"]');
});

test("the texts of a value are its members that are texts, and what is no record has none", () => {
	expect(textsOf({ path: "/a", limit: 5, nested: {} })).toEqual({ path: "/a" });

	for (const value of [null, undefined, "text", 5, []]) expect(textsOf(value)).toEqual({});
});
