import type { TestBackgroundPrograms } from "../../src/test/index.ts";

import { expect, test } from "bun:test";
import { fileURLToPath } from "node:url";

import { Effect } from "effect";

import { NoAnswer, TestHost } from "../../src/test/index.ts";
import { plugin } from "../fixture-worktrees/src/server.ts";

const folder = fileURLToPath(new URL("../fixture-worktrees", import.meta.url));

const programs: TestBackgroundPrograms = async (program, [repository], where) => {
	if (program === "list") return where === "/gone" ? "folder-refused" : { standardOutput: "one" };

	return { exitCode: repository === "/project" ? 0 : 3 };
};

const hosts = {
	Bun: () => Effect.succeed(TestHost.inBun(plugin, { background: programs })),
	"the runner": () => TestHost.inRunner(folder, { background: programs }),
};

for (const [place, makeHost] of Object.entries(hosts)) {
	test(`a plugin answers about repositories and their worktrees, in ${place}`, async () => {
		const host = await Effect.runPromise(makeHost());
		const check = (repository: string) => Effect.runPromise(host.checkWorktree({ repository, folder: "/worktree" }));

		expect(await Effect.runPromise(host.listRepositories("/project"))).toEqual({
			repositories: [{ folder: "/project/one", worktrees: [] }],
		});

		expect(await check("/project")).toEqual({ holds: [] });
		expect(await check("/other")).toEqual({ holds: [{ kind: "files", count: 3 }] });
	});

	test(`the person reads why there are no repositories, in ${place}`, async () => {
		const host = await Effect.runPromise(makeHost());

		expect(await Effect.runPromise(Effect.flip(host.listRepositories("/gone")))).toEqual(
			new NoAnswer({ problem: "list may not run in that folder, or the folder is gone" }),
		);
	});
}
