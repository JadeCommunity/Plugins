import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { Effect } from "effect";

import { Recording, TestHost } from "../../src/test/index.ts";
import { plugin } from "../fixture/src/server.ts";

let folder = "";

beforeEach(async () => {
	folder = await mkdtemp(join(tmpdir(), "jade-recording-"));
});

afterEach(async () => {
	await rm(folder, { recursive: true });
});

function readSteps(...steps: string[]) {
	const path = join(folder, "session.jsonl");

	return Effect.promise(() => Bun.write(path, `${steps.join("\n")}\n`)).pipe(Effect.andThen(Recording.read(path)));
}

const start = '{"start":{"session":"session-1","agentSession":null,"run":7},"expect":{"arguments":[],"actions":[]}}';

test("a replay gives the steps that differ, with the line of each one", async () => {
	const recording = readSteps(
		start,
		'{"output":{"type":"time"},"expect":[{"write":7}]}',
		'{"input":7}',
		'{"output":"not JSON","expect":[]}',
		'{"command":{"prompt":"hello"},"expect":[{"write":"other"}]}',
		'{"command":"cancel","expect":[]}',
		'{"exit":null,"expect":[]}',
	);

	const replayed = await Effect.runPromise(
		Effect.flatMap(recording, (steps) => Recording.replay(steps, TestHost.inBun(plugin), "fixture")),
	);

	const prompt = [{ text: "hello", type: "text" }];

	expect(Recording.differences(replayed)).toEqual([
		{ line: 5, expected: [{ write: "other" }], actual: [{ write: prompt }] },
	]);

	expect(Recording.sent(replayed)).toEqual([7, prompt]);
});

test("a line that is no step fails, and the error names the recording and the line", async () => {
	const failure = await Effect.runPromise(Effect.flip(readSteps(start, '{"outputs":[]}')));

	expect(failure).toBeInstanceOf(Recording.RecordingInvalid);
	expect(failure.message).toStartWith("session, line 2: ");
});
