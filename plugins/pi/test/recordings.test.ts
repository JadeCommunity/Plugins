import { expect, test } from "bun:test";
import { fileURLToPath } from "node:url";

import { buildServer } from "@jade/plugin-sdk/build";
import { Recording, TestHost } from "@jade/plugin-sdk/test";
import { Effect } from "effect";

import { plugin } from "../src/server.ts";

const root = fileURLToPath(new URL("../", import.meta.url));
const bundle = await Effect.runPromise(buildServer(root));

const hosts = {
	Bun: () => Effect.succeed(TestHost.inBun(plugin)),
	"the runner": () => TestHost.inRunner(bundle),
};

for (const [place, makeHost] of Object.entries(hosts)) {
	for (const name of ["text-and-tool-call", "cancel", "retry-after-error", "models"]) {
		test(`${name} gives what it expects in ${place}`, async () => {
			const replayed = await Effect.runPromise(
				Effect.gen(function* () {
					const recording = yield* Recording.read(`${root}recordings/${name}.jsonl`);
					const host = yield* makeHost();
					const steps = yield* Recording.replay(recording, host, "pi");

					return { steps, taken: Recording.taken(recording), log: host.log };
				}),
			);

			expect(Recording.differences(replayed.steps)).toEqual([]);
			expect(Recording.sent(replayed.steps)).toEqual(replayed.taken);
			expect(replayed.log).toEqual([]);
		});
	}
}
