import type { TestBackgroundPrograms } from "../../src/test/index.ts";

import { expect, test } from "bun:test";
import { fileURLToPath } from "node:url";

import { Effect } from "effect";

import { BackgroundProgramFailed } from "../../src/server/index.ts";
import { makeBackgroundPrograms } from "../../src/server/make-background.ts";
import { NoAnswer, TestHost } from "../../src/test/index.ts";
import { plugin } from "../fixture-changes/src/server.ts";

const folder = fileURLToPath(new URL("../fixture-changes", import.meta.url));

/** Programs that end after a while, the later ones sooner. */
const programs: TestBackgroundPrograms = async (program, [name = ""]) => {
	if (program === "list") return { standardOutput: name === "uncommitted" ? "one\n" : "one\ntwo\nthree\n" };

	if (program === "ask") {
		await Bun.sleep(20 - name.length * 3);

		return { exitCode: name.length };
	}

	if (name === "large") return { standardOutput: "é".repeat(1_500_000) };

	return name === "late" ? "timed-out" : { standardOutput: name === "empty" ? "" : `of ${name}` };
};

const hosts = {
	Bun: () => Effect.succeed(TestHost.inBun(plugin, { background: programs })),
	"the runner": () => TestHost.inRunner(folder, { background: programs }),
};

for (const [place, makeHost] of Object.entries(hosts)) {
	test(`a look goes on from program to program and gives one answer, in ${place}`, async () => {
		const host = await Effect.runPromise(makeHost());

		const both = Effect.all(
			[
				host.look({ folder: "/project", edited: ["/project/a"] }),
				host.look({ folder: "/project", comparison: "uncommitted", session: "session-2" }),
			],
			{ concurrency: "unbounded" },
		);

		const [first, second] = await Effect.runPromise(both);

		expect(first.marks).toEqual({ linesAdded: 1, linesRemoved: 0 });
		expect(first.repositories.map(({ name }) => name)).toEqual(["one 3", "two 3", "three 5"]);
		expect(second.repositories.map(({ name }) => name)).toEqual(["one 3"]);
	});

	test(`a look for the marks alone leaves the repositories out, in ${place}`, async () => {
		const host = await Effect.runPromise(makeHost());

		expect(await Effect.runPromise(host.look({ folder: "/project", files: false }))).toEqual({
			marks: { linesAdded: 0, linesRemoved: 0 },
			repositories: [],
		});
	});

	test(`the output of a program goes to the client as it is, in ${place}`, async () => {
		const host = await Effect.runPromise(makeHost());
		const read = (path: string) => Effect.runPromise(host.readFile({ repository: "/project", path }));

		expect(await read("file")).toEqual({ patch: "of file" });
		expect(await read("empty")).toBe("gone");
	});

	test(`the person reads why there is no answer, in ${place}`, async () => {
		const host = await Effect.runPromise(makeHost());
		const late = await Effect.runPromise(Effect.flip(host.readFile({ repository: "/project", path: "late" })));
		const large = await Effect.runPromise(Effect.flip(host.readFile({ repository: "/project", path: "large" })));
		const defect = await Effect.runPromise(Effect.flip(host.look({ folder: "/project", session: "defect" })));

		expect(late).toEqual(new NoAnswer({ problem: "show ran for longer than its limit" }));
		expect(large.message).toBe("show wrote more than its limit");
		expect(defect).toBeInstanceOf(NoAnswer);
		expect(host.log).toMatchObject([{ level: "error", text: expect.stringContaining("a mistake in a function") }]);
	});
}

/** The functions of the host, whose `start` is `start`, and whose outputs are `output`. */
function programsOf(start: () => number, output = new Uint8Array()) {
	const released: number[] = [];

	const { service, onEnded } = makeBackgroundPrograms({
		start,
		read: (_, offset, length) => output.slice(offset, offset + Math.min(length, 1024 * 1024)),
		release: (program) => void released.push(program),
	});

	return { service, onEnded, released };
}

test("a refusal of the host is an error with its reason, and a mistake in the call is a defect", async () => {
	const refuse = (payload: string) => {
		return programsOf(() => {
			throw Object.assign(new Error(payload), { payload });
		}).service;
	};

	const refused = refuse("argument-refused").run("git", ["-C", "/"], { folder: "/project" });
	const mistaken = refuse("something else").run("git", [], { folder: "/project" });

	expect(await Effect.runPromise(Effect.flip(refused))).toEqual(
		new BackgroundProgramFailed({ program: "git", reason: "argument-refused" }),
	);

	await expect(Effect.runPromise(mistaken)).rejects.toThrow("something else");
});

test("an output of several parts is one text, and the host forgets it", async () => {
	const written = `x${"é".repeat(1_500_000)}`;
	const output = new TextEncoder().encode(written);
	const { service, onEnded, released } = programsOf(() => 7, output);
	const running = Effect.runPromise(service.run("git", ["log"], { folder: "/project" }));

	onEnded({ program: 7, outcome: { tag: "exited", val: 1 }, outputBytes: output.length, standardError: "why" });

	const { exitCode, standardOutput, standardError } = await running;

	expect({ exitCode, standardError }).toEqual({ exitCode: 1, standardError: "why" });
	expect(standardOutput === written).toBe(true);
	expect(released).toEqual([7]);
});

test("a program that nobody waits for any more ends", async () => {
	const { service, released } = programsOf(() => 7);

	await Effect.runPromise(service.run("git", [], { folder: "/project" }).pipe(Effect.timeoutOption("5 millis")));

	expect(released).toEqual([7]);
});
