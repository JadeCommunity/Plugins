import type { TestHostOptions } from "../../src/test/index.ts";

import { expect, test } from "bun:test";
import { fileURLToPath } from "node:url";

import { Effect } from "effect";

import { PluginFailed, TestHost } from "../../src/test/index.ts";
import { plugin } from "../fixture/src/server.ts";

const folderOf = (path: string) => fileURLToPath(new URL(path, import.meta.url));

const hosts = {
	Bun: (options?: TestHostOptions) => Effect.succeed(TestHost.inBun(plugin, options)),
	"the runner": (options?: TestHostOptions) => TestHost.inRunner(folderOf("../fixture"), options),
};

for (const [place, makeHost] of Object.entries(hosts)) {
	/** A host with the session `session-1`, and a function that gives the plugin a message of the agent. */
	const open = async () => {
		const host = await Effect.runPromise(makeHost());

		await Effect.runPromise(host.start({ session: "session-1", agent: "fixture" }));

		const receive = (type: string) => host.output("session-1", JSON.stringify({ type }));

		return { host, receive, run: (type: string) => Effect.runPromise(receive(type)) };
	};

	test(`a plugin runs the programs of the test in ${place}`, async () => {
		const host = await Effect.runPromise(
			makeHost({ programs: { fixture: ([flag]) => ({ standardOutput: `1 ${flag}` }) } }),
		);

		expect(await Effect.runPromise(host.detect("fixture"))).toEqual({
			version: "/usr/local/bin/fixture 1 --version",
			signIn: { tag: "signed-in" },
			support: { tag: "supported" },
		});
	});

	test(`a program that is missing or that fails gives its error in ${place}`, async () => {
		const missing = await Effect.runPromise(makeHost());
		const slow = await Effect.runPromise(makeHost({ programs: { fixture: () => "ProgramTimedOut" } }));

		expect(await Effect.runPromise(missing.detect("fixture"))).toMatchObject({
			support: { tag: "unsupported", val: "fixture is not on the PATH of the host" },
		});

		expect(await Effect.runPromise(slow.detect("fixture"))).toMatchObject({
			support: { tag: "unsupported", val: "fixture ran for longer than its limit" },
		});
	});

	test(`a call that fails says where in the sources, and the next one works, in ${place}`, async () => {
		const { receive, run } = await open();
		const failure = await Effect.runPromise(Effect.flip(receive("fail")));

		expect(failure).toBeInstanceOf(PluginFailed);
		expect(failure.message).toStartWith("Error: a mistake in a function");
		expect(failure.message).toMatch(/failInside.*\/src\/server\.ts:16:/);
		expect(await run("other")).toEqual([]);
	});

	test(`a promise gets a signal that aborts with its fiber in ${place}`, async () => {
		const { run } = await open();

		expect(await run("signal")).toEqual([{ write: "aborted" }]);
	});

	test(`a fiber of the session goes on with the next call in ${place}`, async () => {
		const { run } = await open();

		expect(await run("later")).toEqual([]);
		await Bun.sleep(10);
		expect(await run("other")).toEqual([{ write: "late" }]);
	});

	test(`the clock stops where the test sets it in ${place}`, async () => {
		const { host, run } = await open();

		host.setTime(1_797_550_281_977);

		expect(await run("time")).toEqual([{ write: 1_797_550_281_977 }]);
	});

	test(`the log has the level and the text of each entry in ${place}`, async () => {
		const { host, run } = await open();

		await run("log");

		expect(host.log).toEqual([
			{ level: "information", text: "shown" },
			{ level: "error", text: "broken" },
		]);
	});
}

test("only the runner shows that a global of Bun is missing", async () => {
	const found = Object.values(hosts).map((makeHost) => {
		return Effect.gen(function* () {
			const host = yield* makeHost();

			yield* host.start({ session: "session-1", agent: "fixture" });

			return yield* host.output("session-1", '{"type":"urls"}');
		});
	});

	expect(await Effect.runPromise(Effect.all(found))).toEqual([[{ write: true }], [{ write: false }]]);
});

test("a server.js that does not load gives the error of the plugin", async () => {
	// Inside the package, so that the configuration finds the SDK by its name.
	const folder = folderOf("../../dist/broken/");
	const source =
		'const fail = () => { throw new Error("no configuration"); }; export const plugin = { agents: fail() };';

	await Bun.write(`${folder}src/server.ts`, source);
	await Bun.write(`${folder}tsdown.config.ts`, Bun.file(folderOf("../fixture/tsdown.config.ts")));

	const failure = await Effect.runPromise(Effect.flip(TestHost.inRunner(folder)));

	expect(failure).toBeInstanceOf(PluginFailed);
	expect(failure.message).toStartWith("Error: no configuration");
});
