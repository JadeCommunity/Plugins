import type { JsonValue } from "@jade/plugin-sdk/server";

import { expect, test } from "bun:test";
import { fileURLToPath } from "node:url";

import { Recording } from "@jade/plugin-sdk/test";
import { Effect } from "effect";

import { places } from "./support.ts";

const folder = fileURLToPath(new URL("../recordings/", import.meta.url));
const names = [...new Bun.Glob("*.jsonl").scanSync(folder)].map((file) => file.slice(0, -".jsonl".length)).sort();

test("every recording plays", () => {
	expect(names).toHaveLength(15);
});

for (const { place, makeHost } of places) {
	const replay = Effect.fnUntraced(function* (name: string) {
		const recording = yield* Recording.read(`${folder}${name}.jsonl`);
		const host = yield* makeHost();
		const steps = yield* Recording.replay(recording, host, "claude-code");

		return { recording, steps, log: host.log };
	});

	test.each(names)(`%s gives what it expects in ${place}`, async (name) => {
		const { recording, steps, log } = await Effect.runPromise(replay(name));
		const commands = steps.filter(({ step }) => "command" in step);
		const others = steps.filter(({ step }) => !("command" in step));

		expect(Recording.differences(steps)).toEqual([]);
		expect(Recording.sent(commands)).toEqual(Recording.taken(recording));
		expect(log).toEqual([]);

		// Only a command of the person answers what Claude Code asks (D-0034).
		expect(Recording.sent(others).filter(isAnswer)).toEqual([]);
	});
}

function isAnswer(message: JsonValue): boolean {
	return JSON.stringify(message).includes('"control_response"');
}
