import { fileURLToPath } from "node:url";

import { Recording, TestHost } from "@jade/plugin-sdk/test";
import { Effect } from "effect";

const root = fileURLToPath(new URL("../", import.meta.url));

/** Writes what a plugin does into the `expect` of a recording, which is a file `plugins/<plugin>/recordings/<name>.jsonl`. */
const writeExpected = Effect.fnUntraced(function* (path: string) {
	const folder = /^plugins\/[^/]+(?=\/recordings\/[^/]+\.jsonl$)/.exec(path)?.[0];

	if (folder === undefined)
		return yield* Effect.die(
			`Name a recording, as --input recording=plugins/pi/recordings/cancel.jsonl, and not ${path}`,
		);

	const { plugin } = yield* Effect.promise(() => import(`${root}${folder}/src/server.ts`));
	const [agent] = plugin.agents.keys();

	const recording = yield* Recording.read(`${root}${path}`);
	const steps = yield* Recording.replay(recording, TestHost.inBun(plugin), agent);
	const lines = yield* Recording.writeExpected(`${root}${path}`, steps);

	yield* Effect.log(lines.length === 0 ? "No step changed" : `Wrote the lines ${lines.join(", ")}. Read them.`);
});

const { recording = "" } = JSON.parse(process.env.DEVENV_TASK_INPUT ?? "{}");

await Effect.runPromise(writeExpected(recording));
