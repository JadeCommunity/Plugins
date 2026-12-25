import { expect, test } from "bun:test";
import { fileURLToPath } from "node:url";

import { buildServer } from "@jade/plugin-sdk/build";
import { Recording, TestHost } from "@jade/plugin-sdk/test";
import { Effect } from "effect";

import { plugin } from "../src/server.ts";

const root = fileURLToPath(new URL("../", import.meta.url));
const folder = `${root}recordings/`;
const bundle = await Effect.runPromise(buildServer(root));

const names = [...new Bun.Glob("*.jsonl").scanSync(folder)].map((file) => file.replace(".jsonl", "")).toSorted();

const hosts = {
	Bun: () => Effect.succeed(TestHost.inBun(plugin)),
	"the runner": () => TestHost.inRunner(bundle),
};

/** Plays a recording through the plugin. */
const play = Effect.fnUntraced(function* (name: string, makeHost: (typeof hosts)[keyof typeof hosts]) {
	const recording = yield* Recording.read(`${folder}${name}.jsonl`);
	const host = yield* makeHost();
	const steps = yield* Recording.replay(recording, host, "pi");

	return { steps, taken: Recording.taken(recording), log: host.log };
});

/** What the driver asked of the host on every step of a recording. */
async function actionsOf(name: string) {
	const { steps } = await Effect.runPromise(play(name, hosts.Bun));

	return steps.flatMap(({ actions }) => actions);
}

for (const [place, makeHost] of Object.entries(hosts)) {
	for (const name of names) {
		test(`${name} gives what it expects in ${place}, and sends Pi what Pi took`, async () => {
			const { steps, taken, log } = await Effect.runPromise(play(name, makeHost));

			expect(Recording.differences(steps)).toEqual([]);
			expect(Recording.sent(steps)).toEqual(taken);
			expect(log).toEqual([]);
		});
	}
}

// What the recordings expect comes from the Rust plugin. These tests say what must hold in it, whoever wrote it.

test("a turn ends once, and only when Pi has nothing more to do", async () => {
	for (const name of ["retry-after-error", "retry-exhausted", "cancel", "edit-and-write", "text-and-tool-call"]) {
		const { steps } = await Effect.runPromise(play(name, hosts.Bun));

		const endings = steps.filter(({ actions }) => {
			return actions.some((action) => action !== "stop" && "endTurn" in action);
		});

		expect(endings).toMatchObject([{ step: { output: { type: "agent_settled" } } }]);
	}
});

test("the parts of the context add up to the tokens in use in every session", async () => {
	for (const name of names) {
		const usages = (await actionsOf(name)).flatMap((action) => {
			const update = JSON.parse(JSON.stringify(action)).emit;

			return update?.kind === "session/usage" ? [update.usage] : [];
		});

		for (const { usedTokens, parts } of usages)
			expect(parts.reduce((sum: number, { tokens }: { tokens: number }) => sum + tokens, 0)).toBe(usedTokens);
	}
});

test("an error shows only when Pi gives up", async () => {
	const notice = { emit: { message: expect.stringContaining("error-") } };

	expect(await actionsOf("retry-after-error")).not.toContainEqual(expect.objectContaining(notice));

	expect(await actionsOf("retry-exhausted")).toContainEqual({
		emit: expect.objectContaining({
			message: "error-1-1",
			content: [{ type: "text", text: expect.stringContaining("529") }],
		}),
	});
});

test("a Pi without a provider asks for a sign-in, and the driver leaves the turn and the process to the host", async () => {
	const last = (await actionsOf("not-signed-in")).slice(-2);

	expect(last).toEqual([
		{ emit: expect.objectContaining({ kind: "session/message" }) },
		{ signInRequired: expect.stringContaining("/login") },
	]);
});

test("a resumed session goes on with its thinking level and not with the default of Pi", async () => {
	const levels = (await actionsOf("resumed-configuration")).flatMap((action) => {
		return JSON.stringify(action).match(/"currentValue":"(low|high)"/)?.[1] ?? [];
	});

	expect(levels.at(-1)).toBe("low");
});
