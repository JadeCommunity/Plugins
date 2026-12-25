import { expect, test } from "bun:test";

import { choiceOf, selectOption } from "../../src/contract/index.ts";

test("an option has its choices, and a choice without a name has the one of its value", () => {
	expect(selectOption("effort", "Effort", "thinkingLevel", "low", ["low", "xhigh"].map(choiceOf))).toEqual({
		identifier: "effort",
		name: "Effort",
		category: "thinkingLevel",
		control: {
			type: "select",
			currentValue: "low",
			choices: [
				{ value: "low", name: "Low" },
				{ value: "xhigh", name: "Xhigh" },
			],
		},
	});
});
