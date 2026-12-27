import type { ChangedRepository } from "@jade/plugin-sdk/contract";

import { BackgroundPrograms, FileChangeContent, Plugin } from "@jade/plugin-sdk/server";
import { Effect } from "effect";

function failInside(): never {
	throw new Error("a mistake in a function");
}

const none = { files: [], count: 0, linesAdded: 0, linesRemoved: 0 };

const repositoryNamed = (folder: string, name: string): ChangedRepository => {
	return { folder, name, comparedWith: "HEAD", edited: none };
};

export const plugin = Plugin.make({
	changes: {
		look: Effect.fnUntraced(function* ({ folder, session, comparison, edited }) {
			const programs = yield* BackgroundPrograms;

			if (session === "defect") return yield* Effect.sync(failInside);

			// Each program ends in a call of its own, and some of them side by side.
			const { standardOutput } = yield* programs.run("list", [comparison], { folder });
			const names = standardOutput.split("\n").filter((name) => name !== "");

			const repositories = yield* Effect.forEach(
				names,
				Effect.fnUntraced(function* (name) {
					yield* Effect.yieldNow;

					const { exitCode } = yield* programs.run("ask", [name], { folder });

					return repositoryNamed(`${folder}/${name}`, `${name} ${exitCode}`);
				}),
				{ concurrency: "unbounded" },
			);

			return { marks: { linesAdded: edited.length, linesRemoved: 0 }, repositories };
		}),

		readFile: Effect.fnUntraced(function* ({ repository, path, oldPath }) {
			const programs = yield* BackgroundPrograms;
			const { beginning, output, outputBytes } = yield* programs.keep("show", [path], { folder: repository });

			if (beginning !== "") return FileChangeContent.Patch(output);

			yield* programs.release(output);

			return outputBytes === 0 && oldPath === undefined ? FileChangeContent.Gone() : FileChangeContent.Binary();
		}),
	},
});
