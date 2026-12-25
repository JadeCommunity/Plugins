import { expect, test } from "bun:test";

import { Effect, Option, Ref } from "effect";

import { Agent, Listing, Plugin } from "../../src/server/index.ts";
import { serve } from "../../src/server/serve.ts";
import { detect, Message, noPrograms, say } from "./support.ts";

/** An agent that says its models one by one and ends with `work`. The driver asks for more about each one. */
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
								const listing = yield* Listing;

								yield* listing.send({ type: "more" });

								if (message.type === "say") {
									yield* Ref.update(names, (last) => [...last, message.text]);
									yield* listing.send(message.text);
								}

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

test("the driver writes to the agent until it gives the offer, and a new listing starts from nothing", async () => {
	for (const name of ["small", "large"]) {
		await driver.listModels("test", []);

		expect(await driver.onListingOutput("test", "not JSON")).toBeUndefined();

		expect(await driver.onListingOutput("test", say(name))).toEqual({
			tag: "write",
			val: new TextEncoder().encode(`{"type":"more"}\n"${name}"\n`),
		});

		expect(await driver.onListingOutput("test", '{"type":"work"}')).toEqual({
			tag: "offer",
			val: `{"models":[{"name":"${name}","value":"${name}"}]}`,
		});
	}
});
