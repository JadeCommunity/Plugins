import { fileURLToPath } from "node:url";

import { Effect } from "effect";

import { makeArchives } from "./release/archives.ts";

/** Where the files of a release go. */
const output = fileURLToPath(new URL("../dist/release", import.meta.url));

const makeRelease = Effect.gen(function* () {
	const { tag } = JSON.parse(process.env.DEVENV_TASK_INPUT ?? "{}");
	const { version, hashes } = yield* makeArchives(output);

	if (tag !== undefined && tag !== `v${version}`)
		return yield* Effect.die(new Error(`The tag ${tag} is not v${version}, the version in each plugin.toml`));

	yield* Effect.log(`The default plugins ${version}, in dist/release\n${hashes}`);
});

await Effect.runPromise(makeRelease);
