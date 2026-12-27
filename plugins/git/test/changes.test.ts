import { expect, test } from "bun:test";
import { rm } from "node:fs/promises";

import { programsOfMachine } from "@jade/plugin-sdk/test";
import { Effect } from "effect";

import { hostInBun, look, places, repositoryAt, short, withFolder } from "./support.ts";

const binary = new Uint8Array([0, 1, 2, 0, 10, 0]);

for (const [place, makeHost] of Object.entries(places)) {
	test(`every kind of change in one repository, in ${place}`, async () => {
		await withFolder(async (folder) => {
			const repository = await repositoryAt(folder, {
				"changed.txt": "one\ntwo\n",
				"staged.txt": "one\n",
				"old name.txt": "the\nsame\ncontent\nhere\n",
				"deleted.txt": "one\ntwo\nthree\n",
				"picture.png": binary,
				"unchanged.txt": "one\n",
			});

			await repository.write("changed.txt", "one\n2\n3\n");
			await repository.write("staged.txt", "one\ntwo\n");
			await repository.git("add", "staged.txt");
			await repository.git("mv", "old name.txt", "ação [1] 新.txt");
			await repository.git("rm", "--quiet", "deleted.txt");
			await repository.write("picture.png", new Uint8Array([...binary, 1]));
			await repository.write("new file.txt", "one\ntwo");
			await repository.write("empty.txt", "");
			await repository.write("new/picture.png", binary);
			await repository.write(".gitignore", "ignored\n");
			await repository.write("ignored", "one\n");

			const host = await makeHost();
			const edited = ["changed.txt", "old name.txt", "new file.txt"].map((path) => `${repository.path}/${path}`);
			const { marks, repositories } = await look(host, { folder: repository.path, edited });
			const [changed] = repositories;

			expect(repositories).toHaveLength(1);
			expect(changed).toMatchObject({ folder: repository.path, branch: "main", comparedWith: "HEAD" });
			expect(changed?.isWorktree).toBeUndefined();

			expect(short(changed?.edited)).toEqual(
				[
					"renamed old name.txt > ação [1] 新.txt +0 -0",
					"modified changed.txt +2 -1",
					"added new file.txt +2 -0",
				].toSorted((one, other) => (pathOf(one) < pathOf(other) ? -1 : 1)),
			);

			expect(short(changed?.others)).toEqual([
				"added .gitignore +1 -0",
				"deleted deleted.txt +0 -3",
				"added empty.txt +0 -0",
				"added new/picture.png binary",
				"modified picture.png binary",
				"modified staged.txt +1 -0",
			]);

			expect(marks).toEqual({ linesAdded: 4, linesRemoved: 1, branch: "main" });
			expect(host.log).toEqual([]);
		});
	});

	test(`seven repositories in one folder, two worktrees and the programs that it takes, in ${place}`, async () => {
		await withFolder(async (folder) => {
			const names = ["Actions", "Application", "Database", "Documentation", "Host", "Nix", "Plugins"];

			for (const name of names) await repositoryAt(folder.at(name), { "file.txt": "one\n" });

			await folder.write("notes.md", "one\n");
			await folder.at("Database").write("file.txt", "two\n");
			await folder.at("Database").write("other.txt", "two\n");

			for (const name of ["Application", "Host"]) {
				await folder.at(name).git("worktree", "add", "--quiet", "-b", "topic", `../Worktrees/${name}/topic`);
				await folder.at(`Worktrees/${name}/topic`).write("file.txt", "one\ntwo\n");
				await folder.at(`Worktrees/${name}/topic`).commit();
			}

			const programs: string[] = [];

			const host = await makeHost((program, parameters, where) => {
				programs.push(`${program} ${parameters[0]}`);

				return programsOfMachine(program, parameters, where);
			});

			const edited = [
				"Worktrees/Host/topic/file.txt",
				"Worktrees/Application/topic/file.txt",
				"Database/file.txt",
				"notes.md",
			];

			const { marks, repositories } = await look(host, {
				folder: folder.path,
				edited: edited.map((path) => `${folder.path}/${path}`),
			});

			expect(repositories.map(({ name, isWorktree = false, edited: { count } }) => [name, isWorktree, count])).toEqual([
				["Application", true, 1],
				["Database", false, 1],
				["Host", true, 1],
				["Actions", false, 0],
				["Application", false, 0],
				["Documentation", false, 0],
				["Host", false, 0],
				["Nix", false, 0],
				["Plugins", false, 0],
			]);

			expect(repositories[0]).toMatchObject({ branch: "topic", comparedWith: "main" });
			expect(repositories[0]?.others).toBeUndefined();
			expect(short(repositories[1]?.others)).toEqual(["added other.txt +1 -0"]);
			expect(marks).toEqual({ linesAdded: 3, linesRemoved: 1, worktrees: 2 });

			// Two for each repository, one for the files that are new, and a few for where the session works.
			expect(programs.length).toBeLessThanOrEqual(26);
		});
	});

	test(`a repository with 10,000 changed files, in ${place}`, async () => {
		await withFolder(async (folder) => {
			const names = Array.from({ length: 10_000 }, (_, index) => `folder-${index % 100}/file-${index}.txt`);
			const repository = await repositoryAt(
				folder,
				Object.fromEntries(names.slice(0, 5000).map((name) => [name, "1\n"])),
			);

			await Promise.all(names.map((name) => repository.write(name, "1\n2\n")));

			const [changed] = (await look(await makeHost(), { folder: repository.path })).repositories;

			expect(changed?.others?.files).toHaveLength(1000);
			expect(changed?.others).toMatchObject({ count: 10_000, linesAdded: 15_000, linesRemoved: 0 });
		});
	}, 60_000);
}

test("a session alone in a worktree has everything in it, until another one works there", async () => {
	await withFolder(async (folder) => {
		const repository = await repositoryAt(folder.at("Host"), { "file.txt": "one\n" });

		await repository.git("worktree", "add", "--quiet", "-b", "topic", "../topic");
		await folder.at("topic").write("file.txt", "two\n");
		await folder.at("topic").write("new.txt", "two\n");

		const host = hostInBun();
		const worktree = folder.at("topic").path;
		const [alone] = (await look(host, { folder: worktree, session: "one" })).repositories;

		expect(alone).toMatchObject({ name: "Host", isWorktree: true, branch: "topic" });
		expect(short(alone?.edited)).toEqual(["modified file.txt +1 -1", "added new.txt +1 -0"]);
		expect(alone?.others).toBeUndefined();

		await look(host, { folder: repository.path, session: "two", edited: [`${worktree}/new.txt`] });

		const { marks, repositories } = await look(host, { folder: worktree, session: "one" });

		expect(repositories[0]?.edited.count).toBe(0);
		expect(repositories[0]?.others?.count).toBe(2);
		expect(marks).toEqual({ linesAdded: 0, linesRemoved: 0 });
	});
});

test("a branch is compared with where it left the newer one of main and origin/main", async () => {
	await withFolder(async (folder) => {
		const origin = await repositoryAt(folder.at("origin"), { "file.txt": "one\n" });

		await folder.git("clone", "--quiet", origin.path, "clone");

		const clone = folder.at("clone");

		// The remote main goes on, and the local one stays behind.
		await origin.write("of-main.txt", "one\n");
		await origin.commit();
		await clone.git("fetch", "--quiet");
		await clone.git("switch", "--quiet", "--no-track", "--create", "topic", "origin/main");
		await clone.write("of-topic.txt", "one\n");
		await clone.commit();

		const host = hostInBun();
		const [onTopic] = (await look(host, { folder: clone.path })).repositories;

		expect(onTopic).toMatchObject({ branch: "topic", comparedWith: "main" });
		expect(short(onTopic?.others)).toEqual(["added of-topic.txt +1 -0"]);

		// Then the local one is newer.
		await clone.git("switch", "--quiet", "main");
		await clone.git("merge", "--quiet", "topic");
		await clone.git("switch", "--quiet", "--create", "later");
		await clone.write("of-later.txt", "one\n");
		await clone.commit();

		const [onLater] = (await look(host, { folder: clone.path })).repositories;

		expect(short(onLater?.others)).toEqual(["added of-later.txt +1 -0"]);

		// On main itself it is what is not pushed.
		await clone.git("switch", "--quiet", "main");

		const [onMain] = (await look(host, { folder: clone.path })).repositories;
		const [uncommitted] = (await look(host, { folder: clone.path, comparison: "uncommitted" })).repositories;

		expect(onMain).toMatchObject({ branch: "main", comparedWith: "origin/main" });
		expect(short(onMain?.others)).toEqual(["added of-topic.txt +1 -0"]);
		expect(uncommitted).toMatchObject({ comparedWith: "HEAD", others: { count: 0 } });
	});
});

test("a default branch with another name, none at all, and a detached commit", async () => {
	await withFolder(async (folder) => {
		const origin = folder.at("origin");

		await origin.git("init", "--quiet", "--initial-branch", "trunk");
		await origin.write("file.txt", "one\n");
		await origin.commit();
		await folder.git("clone", "--quiet", origin.path, "clone");

		const clone = folder.at("clone");

		await clone.git("switch", "--quiet", "--create", "topic");
		await clone.write("file.txt", "two\n");
		await clone.commit();
		await clone.git("switch", "--quiet", "--detach");

		const host = hostInBun();
		const [detached] = (await look(host, { folder: clone.path })).repositories;

		expect(detached?.branch).toBeUndefined();
		expect(detached?.comparedWith).toBe("trunk");
		expect(short(detached?.others)).toEqual(["modified file.txt +1 -1"]);

		// Without a remote nothing says that `trunk` is the default.
		await origin.git("switch", "--quiet", "--create", "topic");
		await origin.write("file.txt", "two\n");

		const [alone] = (await look(host, { folder: origin.path })).repositories;

		expect(alone).toMatchObject({ branch: "topic", comparedWith: "HEAD", others: { count: 1 } });
	});
});

test("a repository without a commit, and a folder without a repository", async () => {
	await withFolder(async (folder) => {
		const repository = folder.at("new");

		await repository.git("init", "--quiet", "--initial-branch", "main");
		await repository.write("staged.txt", "one\n");
		await repository.git("add", "staged.txt");
		await repository.write("new.txt", "one\n");

		const host = hostInBun();
		const [changed] = (await look(host, { folder: repository.path })).repositories;

		expect(changed).toMatchObject({ branch: "main", comparedWith: "HEAD" });
		expect(short(changed?.others)).toEqual(["added new.txt +1 -0", "added staged.txt +1 -0"]);

		await folder.at("empty").write("notes.md", "one\n");

		const edited = [`${folder.path}/empty/notes.md`, "/nowhere/at/all.txt"];

		expect(await look(host, { folder: folder.at("empty").path, edited })).toEqual({ repositories: [] });
		expect(await look(host, { folder: folder.at("missing").path })).toEqual({ repositories: [] });
	});
});

test("a change inside of a submodule is one of the submodule", async () => {
	await withFolder(async (folder) => {
		const library = await repositoryAt(folder.at("library"), { "file.txt": "one\n" });
		const repository = await repositoryAt(folder.at("Host"), { "file.txt": "one\n" });

		await repository.git("submodule", "--quiet", "add", library.path, "the library");
		await repository.commit();
		await repository.at("the library").write("file.txt", "two\n");

		const edited = [`${repository.path}/the library/file.txt`];
		const [submodule, around] = (await look(hostInBun(), { folder: repository.path, edited })).repositories;

		expect(submodule).toMatchObject({ name: "the library", folder: `${repository.path}/the library` });
		expect(submodule?.isWorktree).toBeUndefined();
		expect(short(submodule?.edited)).toEqual(["modified file.txt +1 -1"]);
		expect(around).toMatchObject({ name: "Host", edited: { count: 0 }, others: { count: 0 } });
	});
});

test("a merge of main that stands still shows what the branch changed, and the conflict", async () => {
	await withFolder(async (folder) => {
		const repository = await repositoryAt(folder, { "file.txt": "one\n" });

		await repository.git("switch", "--quiet", "--create", "topic");
		await repository.write("file.txt", "of topic\n");
		await repository.write("of-topic.txt", "one\n");
		await repository.commit();
		await repository.git("switch", "--quiet", "main");
		await repository.write("file.txt", "of main\n");
		await repository.write("of-main.txt", "one\n");
		await repository.commit();
		await repository.git("switch", "--quiet", "topic");
		await repository.git("merge", "main");

		const [changed] = (await look(hostInBun(), { folder: repository.path })).repositories;

		expect(short(changed?.others)).toEqual(["modified file.txt +4 -0", "added of-topic.txt +1 -0"]);
	});
});

test("a worktree inside of its repository is a place of its own, also one that git ignores", async () => {
	await withFolder(async (folder) => {
		const repository = await repositoryAt(folder, { "file.txt": "one\n", ".gitignore": ".ignored\n" });

		await repository.git("worktree", "add", "--quiet", "-b", "one", ".ignored/one");
		await repository.git("worktree", "add", "--quiet", "--detach", "seen/two");
		await repository.at(".ignored/one").write("file.txt", "two\n");
		await repository.at("seen/two").write("file.txt", "two\n");

		const edited = [".ignored/one/file.txt", "seen/two/file.txt"].map((path) => `${repository.path}/${path}`);
		const { marks, repositories } = await look(hostInBun(), { folder: repository.path, edited });

		expect(
			repositories.map(({ folder: path, edited: { count } }) => [path.slice(repository.path.length), count]),
		).toEqual(
			expect.arrayContaining([
				["/.ignored/one", 1],
				["/seen/two", 1],
				["", 0],
			]),
		);

		expect(repositories).toHaveLength(3);
		expect(repositories.find(({ folder: path }) => path === repository.path)?.others?.count).toBe(0);
		expect(marks?.worktrees).toBe(2);
	});
});

test("a file whose folder is gone is still found in its worktree, and a worktree that is gone is left out", async () => {
	await withFolder(async (folder) => {
		const repository = await repositoryAt(folder.at("Host"), { "deep/er/file.txt": "one\n" });

		for (const name of ["kept", "gone"]) await repository.git("worktree", "add", "--quiet", "--detach", `../${name}`);

		await rm(`${folder.path}/kept/deep`, { recursive: true });
		await rm(`${folder.path}/gone`, { recursive: true });

		const edited = ["kept", "gone"].map((name) => `${folder.path}/${name}/deep/er/file.txt`);
		const { repositories } = await look(hostInBun(), { folder: repository.path, edited });

		expect(repositories.map(({ folder: path }) => path)).toEqual([`${folder.path}/kept`, repository.path]);
		expect(short(repositories[0]?.edited)).toEqual(["deleted deep/er/file.txt +0 -1"]);
	});
});

test("one of several repositories that git cannot read is left out, and the only one is a problem", async () => {
	await withFolder(async (folder) => {
		await repositoryAt(folder.at("good"));
		await repositoryAt(folder.at("broken"));
		await folder.at("broken/.git").write("config", "[core");

		const host = hostInBun();
		const { repositories } = await look(host, { folder: folder.path });

		expect(repositories.map(({ name }) => name)).toEqual(["good"]);
		expect(host.log.map(({ level }) => level)).toEqual(["warning"]);
	});

	await withFolder(async (folder) => {
		await repositoryAt(folder, { "file.txt": "one\n" });
		await folder.at(".git").write("index", "nothing");

		const host = hostInBun();
		const { problem } = await Effect.runPromise(
			host.look({ folder: folder.path }).pipe(Effect.catchTag("PluginFailed", Effect.die), Effect.flip),
		);

		expect(problem).toStartWith("git cannot read ");
	});
});

test("without git the person reads why", async () => {
	const host = hostInBun(async () => "not-started");
	const failure = await Effect.runPromise(Effect.flip(host.look({ folder: "/project" })));

	expect(failure.message).toBe("git did not start");
});

function pathOf(line: string): string {
	return line.split(" > ")[1] ?? line.slice(line.indexOf(" ") + 1);
}
