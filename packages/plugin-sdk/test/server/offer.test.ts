import { expect, test } from "bun:test";

import { Effect, Option, Ref } from "effect";

import { Agent, Plugin } from "../../src/server/index.ts";
import { serve } from "../../src/server/serve.ts";
import { detect, Message, noPrograms, say } from "./support.ts";

/** An agent that says its models one by one and ends with `work`. */
const { driver } = serve(
	Plugin.make({
		agents: [
			Agent.make(
				{ identifier: "test", message: Message },
				{
					detect,
					session: () => Effect.die("no test of the offer opens a session"),
					offer: Effect.fnUntraced(function* () {
						const names = yield* Ref.make<string[]>([]);

						return {
							arguments: ["--list"],
							environment: { QUIET: "1" },
							messages: [{ type: "models" }, { type: "end" }],
							onMessage: Effect.fnUntraced(function* (message) {
								if (message.type === "say") yield* Ref.update(names, (last) => [...last, message.text]);

								if (message.type !== "work") return Option.none();

								return Option.some({ models: (yield* Ref.get(names)).map((name) => ({ name, value: name })) });
							}),
						};
					}),
				},
			),
		],
	}),
	noPrograms,
);

test("a listing gives the run of the agent, with its messages as lines", () => {
	expect(driver.listModels("test", [])).toEqual({
		arguments: ["--list"],
		environment: [{ name: "QUIET", value: "1" }],
		input: new TextEncoder().encode('{"type":"models"}\n{"type":"end"}\n'),
	});
});

test("the offer comes once the driver read all of it, and a new listing starts from nothing", async () => {
	const offers: Array<string | undefined> = [];

	for (const name of ["small", "large"]) {
		await driver.listModels("test", []);

		for (const line of ["not JSON", say(name), '{"type":"work"}'])
			offers.push(await driver.onListingOutput("test", line));
	}

	expect(offers).toEqual([
		undefined,
		undefined,
		'{"models":[{"name":"small","value":"small"}]}',
		undefined,
		undefined,
		'{"models":[{"name":"large","value":"large"}]}',
	]);
});
