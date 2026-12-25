import type { ContextPart } from "@jade/plugin-sdk/contract";

import { expect, test } from "bun:test";

import { fitParts } from "@jade/plugin-sdk/contract";

const part = (kind: ContextPart["kind"], tokens: number): ContextPart => ({ kind, tokens, estimated: true });

test("the parts keep their proportion and add up to the total", () => {
	const parts = [part("systemPrompt", 1), part("messages", 1), part("toolUses", 1)];

	for (const total of [2, 3, 100, 1_000_001]) {
		const fitted = fitParts(parts, total);

		expect(fitted.reduce((sum, { tokens }) => sum + tokens, 0)).toBe(total);
		for (const { tokens } of fitted) expect(Math.abs(tokens - total / 3)).toBeLessThanOrEqual(1);
	}
});

test("a part without tokens is left out, and nothing comes of nothing", () => {
	expect(fitParts([part("skills", 0), part("messages", 4)], 9)).toEqual([part("messages", 9)]);
	expect(fitParts([part("messages", 0)], 9)).toEqual([]);
	expect(fitParts([part("messages", 4)], 0)).toEqual([]);
});
