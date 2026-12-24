import { expect, test } from "bun:test";

import { contentOf } from "../../scripts/generate/definition.ts";

test("the values that a later version adds are left out", () => {
	const status = {
		anyOf: [
			{ const: "pending", description: "Not started." },
			{ type: "string", not: { enum: ["pending"] } },
		],
	};

	expect(contentOf(status, "Status")).toEqual({
		kind: "enumeration",
		values: [{ value: "pending", description: "Not started." }],
	});
});

test("a member that can be null keeps the type that it has besides", () => {
	const node = {
		type: "object",
		properties: { title: { type: ["string", "null"] }, cost: { anyOf: [{ $ref: "#/$defs/Cost" }, { type: "null" }] } },
		required: ["title"],
	};

	expect(contentOf(node, "Usage")).toMatchObject({
		kind: "record",
		members: [
			{ name: "title", optional: false, nullable: true, content: { kind: "primitive", type: "string" } },
			{ name: "cost", optional: true, nullable: true, content: { kind: "reference", definition: "Cost" } },
		],
	});
});

test("a schema that the generator does not know fails, and the error says where", () => {
	const node = { type: "object", properties: { size: { type: ["string", "number"] } } };

	expect(() => contentOf(node, "Window")).toThrow("Window.size: a schema that this generator does not know");
});
