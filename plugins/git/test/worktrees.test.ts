import type { TestFolder } from "./support.ts";
import type { TestBackgroundPrograms, TestProgramEnd } from "@jade/plugin-sdk/test";

import { expect, test } from "bun:test";
import { chmod, rm } from "node:fs/promises";

import { programsOfMachine } from "@jade/plugin-sdk/test";
import { Effect } from "effect";

import { hostInBun, places, repositoryAt, withFolder } from "./support.ts";

/** The programs of the machine, but for `gh`, which answers `gh`. */
function programsWith(gh: TestProgramEnd | "not-started", asked: string[][] = []): TestBackgroundPrograms {
	return async (program, parameters, folder) => {
		if (program !== "gh") return programsOfMachine(program, parameters, folder);

		asked.push([...parameters]);

		return gh;
	};
}

const noPullRequest = programsWith({ standardOutput: "" });

function list(folder: TestFolder, host = hostInBun()) {
	return Effect.runPromise(host.listRepositories(folder.path));
}

async function holdsOf(worktree: TestFolder, programs: TestBackgroundPrograms = noPullRequest) {
	const host = hostInBun(programs);
	const { holds } = await Effect.runPromise(host.checkWorktree({ repository: "/unused", folder: worktree.path }));

	return holds;
}

/** A repository on `main` that is pushed, with a worktree on the branch `topic` beside it. */
async function withWorktree(use: (worktree: TestFolder, repository: TestFolder) => Promise<void>): Promise<void> {
	await withFolder(async (folder) => {
		await folder.at("remote").git("init", "--quiet", "--bare", "--initial-branch", "main");

		const files = { "file.txt": "one\n", ".gitignore": "ignored\n.env\ntarget/\nnode_modules/\nother/\n" };
		const repository = await repositoryAt(folder.at("repository"), files);

		await repository.git("remote", "add", "origin", "../remote");
		await repository.git("push", "--quiet", "--set-upstream", "origin", "main");
		await repository.git("worktree", "add", "--quiet", "-b", "topic", "../Worktrees/repository/topic");
		await use(folder.at("Worktrees/repository/topic"), repository);
	});
}

for (const [place, makeHost] of Object.entries(places)) {
	test(`the repositories of a folder and their worktrees, in ${place}`, async () => {
		await withFolder(async (folder) => {
			await repositoryAt(folder.at("Plugins"));
			await repositoryAt(folder.at("Host"));
			await folder.write("notes.md", "one\n");
			await folder.at("Host").git("worktree", "add", "--quiet", "-b", "topic", "../Worktrees/Host/topic");
			await folder.at("Host").git("worktree", "add", "--quiet", "--detach", "../Worktrees/Host/try");

			expect(await list(folder, await makeHost())).toEqual({
				repositories: [
					{
						folder: `${folder.path}/Host`,
						branch: "main",
						worktrees: [
							{ folder: `${folder.path}/Worktrees/Host/topic`, branch: "topic" },
							{ folder: `${folder.path}/Worktrees/Host/try` },
						],
					},
					{ folder: `${folder.path}/Plugins`, branch: "main", worktrees: [] },
				],
			});
		});
	});

	test(`nothing would be lost, and then something, in ${place}`, async () => {
		await withWorktree(async (worktree) => {
			const host = await makeHost(noPullRequest);
			const check = () => Effect.runPromise(host.checkWorktree({ repository: "/unused", folder: worktree.path }));

			expect(await check()).toEqual({ holds: [] });

			await worktree.write("new.txt", "one\n");

			expect(await check()).toEqual({ holds: [{ kind: "files", count: 1, paths: ["new.txt"] }] });
		});
	});
}

test("a project inside of a repository, or in a worktree of one, has that repository", async () => {
	await withFolder(async (folder) => {
		const repository = await repositoryAt(folder.at("repository"), { "inside/file.txt": "one\n" });
		const worktrees = [{ folder: `${folder.path}/worktree`, branch: "topic" }];

		await repository.git("worktree", "add", "--quiet", "-b", "topic", "../worktree");

		const expected = { repositories: [{ folder: repository.path, branch: "main", hasProject: true, worktrees }] };

		expect(await list(repository.at("inside"))).toEqual(expected);
		expect(await list(folder.at("worktree"))).toEqual(expected);
	});
});

test("a worktree that is gone is left out, and a folder without repositories has none", async () => {
	await withFolder(async (folder) => {
		expect(await list(folder)).toEqual({ repositories: [] });

		const repository = await repositoryAt(folder.at("repository"));

		await repository.git("worktree", "add", "--quiet", "-b", "gone", "../gone");
		await rm(folder.at("gone").path, { recursive: true });

		expect((await list(folder)).repositories).toEqual([{ folder: repository.path, branch: "main", worktrees: [] }]);
	});
});

test("a worktree in the folder of the project does not bring a repository from outside", async () => {
	await withFolder(async (folder) => {
		const outside = await repositoryAt(folder.at("outside"));

		await repositoryAt(folder.at("project/inside"));
		await outside.git("worktree", "add", "--quiet", "-b", "topic", "../project/of-outside");

		const { repositories } = await list(folder.at("project"));

		expect(repositories.map((repository) => repository.folder)).toEqual([`${folder.path}/project/inside`]);
	});
});

test("a worktree stands for a first folder without files", async () => {
	await withFolder(async (folder) => {
		const source = await repositoryAt(folder.at("source"));

		await source.git("clone", "--quiet", "--bare", ".", "../project/repository.git");
		await folder.at("project/repository.git").git("worktree", "add", "--quiet", "../work", "main");

		const { repositories } = await list(folder.at("project"));

		expect(repositories).toMatchObject([{ folder: `${folder.path}/project/work` }]);
	});
});

test("files that are not committed hold a worktree, also when the person hides them from git", async () => {
	await withWorktree(async (worktree) => {
		await worktree.git("config", "status.showUntrackedFiles", "no");
		await worktree.git("mv", "file.txt", "renamed.txt");
		await worktree.write(".gitignore", "");

		for (let index = 0; index < 30; index += 1) await worktree.write(`new-${index}.txt`, "one\n");

		const [hold, ...others] = await holdsOf(worktree);

		expect(others).toEqual([]);
		expect(hold).toMatchObject({ kind: "files", count: 32 });
		expect(hold?.paths).toHaveLength(20);
		expect(hold?.paths?.slice(0, 2)).toEqual([".gitignore", "renamed.txt"]);
	});
});

test("only ignored files that nothing makes again hold a worktree", async () => {
	await withWorktree(async (worktree) => {
		await worktree.write("target/debug/build", "one\n");
		await worktree.write("packages/one/node_modules/two/index.js", "one\n");

		expect(await holdsOf(worktree)).toEqual([]);

		await worktree.write(".env", "SECRET=1\n");
		await worktree.write("other/notes.md", "one\n");

		expect(await holdsOf(worktree)).toEqual([{ kind: "ignoredFiles", count: 2, paths: [".env", "other/"] }]);
	});
});

test("commits hold a worktree until the main branch has their changes", async () => {
	await withWorktree(async (worktree, repository) => {
		await worktree.write("file.txt", "one\ntwo\n");
		await worktree.commit();
		await worktree.write("other.txt", "one\n");
		await worktree.commit();

		expect(await holdsOf(worktree)).toEqual([{ kind: "commits", count: 2 }]);

		// A merge with rebase makes other commits with the same changes.
		await repository.commit("Meanwhile");
		await repository.git("cherry-pick", "topic~1", "topic");
		await repository.git("push", "--quiet");
		await repository.git("reset", "--quiet", "--hard", "HEAD~3");

		expect(await holdsOf(worktree)).toEqual([]);
	});
});

test("a merged pull request frees the commits that it had, and no later one", async () => {
	await withWorktree(async (worktree) => {
		await worktree.write("file.txt", "one\ntwo\n");
		await worktree.commit();

		const asked: string[][] = [];
		const merged = programsWith(
			{ standardOutput: `${"0".repeat(40)}\n${await worktree.git("rev-parse", "HEAD")}\n` },
			asked,
		);

		expect(await holdsOf(worktree, merged)).toEqual([]);
		expect(asked).toHaveLength(1);
		expect(asked[0]?.slice(0, 6)).toEqual(["pr", "list", "--head", "topic", "--state", "merged"]);

		await worktree.write("file.txt", "one\ntwo\nthree\n");
		await worktree.commit();

		expect(await holdsOf(worktree, merged)).toEqual([{ kind: "commits", count: 2 }]);
	});
});

test("commits stay with the reason when nobody can say whether they are merged", async () => {
	await withWorktree(async (worktree) => {
		await worktree.write("file.txt", "one\ntwo\n");
		await worktree.commit();

		const offline = programsWith({ exitCode: 1, standardError: "error connecting to api.github.com\ncheck it\n" });

		expect(await holdsOf(worktree, offline)).toEqual([
			{
				kind: "commits",
				count: 1,
				problem: "gh does not know the merged pull requests: error connecting to api.github.com",
			},
		]);

		expect(await holdsOf(worktree, programsWith("not-started"))).toEqual([
			{ kind: "commits", count: 1, problem: "the merged pull requests are not known: gh did not start" },
		]);
	});
});

test("commits without a branch are not in a pull request, and gh is not asked", async () => {
	await withWorktree(async (worktree) => {
		await worktree.git("switch", "--quiet", "--detach");
		await worktree.write("file.txt", "one\ntwo\n");
		await worktree.commit();

		const asked: string[][] = [];

		expect(await holdsOf(worktree, programsWith({}, asked))).toEqual([{ kind: "commits", count: 1 }]);
		expect(asked).toEqual([]);
	});
});

test("a repository without a main branch says that it has none", async () => {
	await withFolder(async (folder) => {
		const repository = await repositoryAt(folder.at("repository"));

		await repository.git("branch", "--move", "trunk");
		await repository.git("worktree", "add", "--quiet", "-b", "topic", "../topic");

		expect(await holdsOf(folder.at("topic"))).toEqual([
			{ kind: "commits", problem: "the repository has no main branch to compare with" },
		]);
	});
});

test("another repository inside of a worktree holds it, and not one in a cache", async () => {
	await withWorktree(async (worktree, repository) => {
		await repositoryAt(worktree.at("node_modules/installed"));

		expect(await holdsOf(worktree)).toEqual([]);

		await repositoryAt(worktree.at("clone"));
		await repository.git("worktree", "add", "--quiet", "-b", "inner", `${worktree.path}/other/inner`);

		const holds = await holdsOf(worktree);
		const nested = holds.find(({ kind }) => kind === "nested");

		expect(holds.map(({ kind }) => kind)).toEqual(["ignoredFiles", "nested"]);
		expect(nested?.count).toBe(2);
		expect(nested?.paths?.toSorted()).toEqual(["clone", "other/inner"]);
	});
});

test("a folder that cannot be read holds a worktree", async () => {
	await withWorktree(async (worktree) => {
		await worktree.write("target/file", "one\n");
		await worktree.write("other/closed/file", "one\n");
		await chmod(`${worktree.path}/other/closed`, 0);

		try {
			const holds = await holdsOf(worktree);

			expect(holds.at(-1)).toMatchObject({ kind: "nested", problem: expect.stringContaining("closed") });
		} finally {
			await chmod(`${worktree.path}/other/closed`, 0o755);
		}
	});
});

test("a worktree that is gone has no answer", async () => {
	await withFolder(async (folder) => {
		const host = hostInBun(noPullRequest);
		const check = host.checkWorktree({ repository: folder.path, folder: `${folder.path}/gone` });
		const error = await Effect.runPromise(Effect.flip(check));

		expect(error.message).toContain("may not run in that folder, or the folder is gone");
	});
});
