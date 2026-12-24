import { expect, spyOn, test } from "bun:test";

import { Cause, Effect } from "effect";

import { serverWith, sessionWith, start } from "./support.ts";

test("what the plugin logs goes to the console of its level, with the cause and the annotations", async () => {
	const information = spyOn(console, "info").mockImplementation(() => {});
	const error = spyOn(console, "error").mockImplementation(() => {});

	const server = serverWith(() => {
		return Effect.gen(function* () {
			yield* Effect.logInfo("started", { attempt: 1 }).pipe(Effect.annotateLogs({ agent: "test" }));
			yield* Effect.logError("it broke", Cause.fail(new Error("no connection")));

			return sessionWith({});
		});
	});

	await start(server);

	const texts = [information, error].map((log) => String(log.mock.calls[0]?.[0]));

	information.mockRestore();
	error.mockRestore();

	expect(texts[0]?.replaceAll(/\s+/g, " ")).toBe('started { "attempt": 1 } agent=test');
	expect(texts[1]).toStartWith("it broke Error: no connection");
});
