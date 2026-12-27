import { BackgroundPrograms, Plugin } from "@jade/plugin-sdk/server";
import { Effect } from "effect";

export const plugin = Plugin.make({
	worktrees: {
		list: Effect.fnUntraced(function* (folder) {
			const programs = yield* BackgroundPrograms;
			const { standardOutput } = yield* programs.run("list", [], { folder });

			return { repositories: [{ folder: `${folder}/${standardOutput}`, worktrees: [] }] };
		}),

		check: Effect.fnUntraced(function* ({ repository, folder }) {
			const programs = yield* BackgroundPrograms;
			const { exitCode } = yield* programs.run("check", [repository], { folder });

			return { holds: exitCode === 0 ? [] : [{ kind: "files", count: exitCode }] };
		}),
	},
});
