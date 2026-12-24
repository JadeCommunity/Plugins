import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

import { buildServer } from "@jade/plugin-sdk/build";
import { Effect } from "effect";

const root = fileURLToPath(new URL("../", import.meta.url));

/** Builds `dist/server.js` of every plugin that has a server side. */
const buildPlugins = Effect.gen(function* () {
	for (const entry of new Bun.Glob("plugins/*/src/server.ts").scanSync(root)) {
		const folder = dirname(dirname(entry));

		yield* buildServer(`${root}${folder}`);
		yield* Effect.log(`Built ${folder}/dist/server.js`);
	}
});

await Effect.runPromise(buildPlugins);
