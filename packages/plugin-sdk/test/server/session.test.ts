import type { Fiber } from "effect";

import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";

import { Effect, Ref } from "effect";

import { Programs, Session } from "../../src/server/index.ts";
import { say, serverWith, sessionWith, start, written } from "./support.ts";

const warnings: string[] = [];

beforeEach(() => {
	warnings.length = 0;
	spyOn(console, "warn").mockImplementation((text: string) => void warnings.push(text));
});

afterEach(() => {
	spyOn(console, "warn").mockRestore();
});

/** A driver that sends each text back with the number of texts that the session had. */
const counting = serverWith(() => {
	return Effect.gen(function* () {
		const session = yield* Session;
		const count = yield* Ref.make(0);

		yield* session.send({ hello: session.identifier });

		return sessionWith({
			arguments: ["--json"],
			environment: { MODE: "test" },
			onMessage: Effect.fnUntraced(function* (message) {
				if (message.type === "say")
					yield* session.send([yield* Ref.updateAndGet(count, (last) => last + 1), message.text]);
			}),
		});
	});
});

test("the start of a session gives the run of the agent, and what the driver sends once it runs", () => {
	expect(start(counting, "one")).toEqual({
		arguments: ["--json"],
		environment: [{ name: "MODE", value: "test" }],
		actions: [written('{"hello":"one"}')],
	});
});

test("each session keeps its state from call to call, until it starts again", async () => {
	await start(counting, "one");
	await start(counting, "two");

	expect(counting.driver.onOutput("one", say("a"))).toEqual([written('[1,"a"]')]);
	expect(counting.driver.onOutput("one", say("b"))).toEqual([written('[2,"b"]')]);
	expect(counting.driver.onOutput("two", say("c"))).toEqual([written('[1,"c"]')]);

	await start(counting, "one");

	expect(counting.driver.onOutput("one", say("d"))).toEqual([written('[1,"d"]')]);
});

test("a call that waits for nothing answers at once, without a promise", async () => {
	await start(counting, "one");

	expect(counting.driver.onOutput("one", say("a"))).toBeArray();
});

test("everything that a driver asks of the host crosses in its order, with what the SDK adds", async () => {
	const server = serverWith(() => {
		return Effect.gen(function* () {
			const session = yield* Session;

			return sessionWith({
				onMessage: Effect.fnUntraced(function* () {
					yield* session.publish({ kind: "session/details", title: "A title" });
					yield* session.askPermission({ identifier: "p", title: "Run it?", options: [] });
					yield* session.askQuestion({ identifier: "q", title: "Which?", input: { type: "confirmation" } });
					yield* session.endTurn("turnEnded");
					yield* session.endTurn();
					yield* session.requireSignIn("Run `agent login`.");
					yield* session.stop;
				}),
			});
		});
	});

	await start(server);

	expect(await server.driver.onOutput("session-1", say("a"))).toEqual([
		{ tag: "emit", val: '{"kind":"session/details","title":"A title","session":"session-1"}' },
		{ tag: "ask-permission", val: '{"identifier":"p","title":"Run it?","options":[],"status":"pending"}' },
		{
			tag: "ask-question",
			val: '{"identifier":"q","title":"Which?","input":{"type":"confirmation"},"status":"pending"}',
		},
		{ tag: "end-turn", val: '"turnEnded"' },
		{ tag: "end-turn", val: undefined },
		{ tag: "sign-in-required", val: "Run `agent login`." },
		{ tag: "stop" },
	]);
});

test("a line that the plugin does not know never fails the call, and one that does not fit is logged once", async () => {
	const seen: string[] = [];

	const server = serverWith(() => {
		return Effect.succeed(
			sessionWith({
				onMessage: ({ type }) => {
					return Effect.sync(() => {
						seen.push(type);
					});
				},
			}),
		);
	});

	await start(server);

	const lines = [
		"not JSON",
		'"text"',
		'{"type":"later","text":4}',
		'{"type":"say","text":4}',
		'{"type":"say","text":5}',
	];

	for (const line of lines) expect(await server.driver.onOutput("session-1", line)).toEqual([]);

	expect(seen).toEqual(["unrecognized"]);

	// The text that is no record, and the text of `say` that is no string, which came twice.
	expect(warnings).toHaveLength(2);
	expect(warnings[1]).toEndWith(
		'Expected string\n  at ["text"]\nthe members of the kind say do not fit\n  at ["type"]',
	);
});

test("a step that fails throws its error, gives the host nothing, and leaves the session as it is", async () => {
	const mistake = new Error("a mistake of the plugin");

	const server = serverWith(() => {
		return Effect.gen(function* () {
			const session = yield* Session;

			return sessionWith({
				onMessage: Effect.fnUntraced(function* (message) {
					yield* session.send(message.type);

					if (message.type === "work") yield* Effect.die(mistake);
				}),
			});
		});
	});

	await start(server);

	expect(() => server.driver.onOutput("session-1", '{"type":"work"}')).toThrow(mistake);
	expect(await server.driver.onOutput("session-1", say("a"))).toEqual([written('"say"')]);
});

test("the fibers of a step end before the host gets the answer", async () => {
	const server = serverWith(() => {
		return Effect.gen(function* () {
			const session = yield* Session;

			return sessionWith({
				onMessage: () => session.send("late").pipe(Effect.delay("5 millis"), Effect.forkChild, Effect.asVoid),
			});
		});
	});

	await start(server);

	expect(await server.driver.onOutput("session-1", say("a"))).toEqual([written('"late"')]);
});

test("a fiber in the scope of the session goes on, and what it sent comes with the next answer", async () => {
	const ended: string[] = [];

	const server = serverWith(() => {
		return Effect.gen(function* () {
			const session = yield* Session;

			yield* Effect.addFinalizer(() => Effect.sync(() => void ended.push("session")));

			return sessionWith({
				onMessage: () => session.send("late").pipe(Effect.delay("5 millis"), Effect.forkScoped, Effect.asVoid),
				onPrompt: () => {
					return Effect.never.pipe(
						Effect.onInterrupt(() => Effect.sync(() => void ended.push("fiber"))),
						Effect.forkScoped({ startImmediately: true }),
						Effect.asVoid,
					);
				},
			});
		});
	});

	await start(server);

	expect(await server.driver.onOutput("session-1", say("a"))).toEqual([]);
	await Bun.sleep(20);
	expect(await server.driver.onCommand("session-1", { tag: "prompt", val: "[]" })).toEqual([written('"late"')]);

	expect(ended).toEqual([]);
	expect(await server.driver.onExit("session-1", 0)).toEqual([]);
	expect(ended).toEqual(["fiber", "session"]);
});

test("a driver that wants a program, or that leaves an error open, does not compile", async () => {
	const server = serverWith(() => {
		return Effect.succeed(
			sessionWith({
				// @ts-expect-error Only the detection has the programs of the host (D-0080).
				onMessage: () => Programs.use((programs) => programs.find("agent")).pipe(Effect.asVoid),

				// @ts-expect-error The driver says what happens on an error, or fails the call with Effect.orDie.
				onPrompt: () => Effect.fail(new Error("the driver forgot this one")),
			}),
		);
	});

	await start(server);

	expect(() => server.driver.onCommand("session-1", { tag: "prompt", val: "[]" })).toThrow(
		"the driver forgot this one",
	);
});

test("the exit gives what the driver does last, and closes the session", async () => {
	const server = serverWith(() => {
		return Effect.gen(function* () {
			const session = yield* Session;

			return sessionWith({ onExit: (code) => session.send({ code: code ?? "signal" }) });
		});
	});

	await start(server);

	expect(await server.driver.onExit("session-1", undefined)).toEqual([written('{"code":"signal"}')]);
	expect(await server.driver.onOutput("session-1", say("a"))).toEqual([]);
	expect(warnings).toEqual(["The host called the driver for the session session-1, which is not open."]);
});

test("a session that starts again without an exit closes the one before", async () => {
	const fibers: Fiber.Fiber<never>[] = [];

	const server = serverWith(() => {
		return Effect.gen(function* () {
			fibers.push(yield* Effect.forkScoped(Effect.never));

			return sessionWith({});
		});
	});

	await start(server);
	await start(server);

	expect(fibers.map((fiber) => fiber.pollUnsafe() !== undefined)).toEqual([true, false]);
});
