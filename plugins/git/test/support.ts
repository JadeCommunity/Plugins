import type { LookOptions, TestBackgroundPrograms, TestHost } from "@jade/plugin-sdk/test";

import { mkdir, mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { TestHost as Host, programsOfMachine } from "@jade/plugin-sdk/test";
import { Effect } from "effect";

import { plugin } from "../src/server.ts";

export function hostInBun(background: TestBackgroundPrograms = programsOfMachine): TestHost.TestHost {
	return Host.inBun(plugin, { background });
}

const pluginFolder = fileURLToPath(new URL("../", import.meta.url));

/** A plugin in each place where it can run, with the real git and the real `find`. */
export const places: Record<string, (background?: TestBackgroundPrograms) => Promise<TestHost.TestHost>> = {
	Bun: async (background) => hostInBun(background),
	"the runner": (background = programsOfMachine) => Effect.runPromise(Host.inRunner(pluginFolder, { background })),
};

/** A folder of a test, which can be a repository. */
export type TestFolder = {
	readonly path: string;

	/** Writes a file, and the folders that it needs. */
	readonly write: (path: string, content: string | Uint8Array) => Promise<void>;

	/** Runs git here, and gives what it wrote. */
	readonly git: (...parameters: string[]) => Promise<string>;

	/** Makes everything here a commit. */
	readonly commit: (message?: string) => Promise<void>;

	/** A folder inside of this one or beside it. */
	readonly at: (path: string) => TestFolder;
};

function folderAt(path: string): TestFolder {
	const git = async (...parameters: string[]) => {
		await mkdir(path, { recursive: true });

		const { PATH = "" } = process.env;
		const author = ["-c", "user.name=Test", "-c", "user.email=test@example.com", "-c", "protocol.file.allow=always"];

		const running = Bun.spawn(["git", ...author, ...parameters], {
			cwd: path,
			env: { PATH, HOME: "/nonexistent", GIT_CONFIG_NOSYSTEM: "1", GIT_EDITOR: "true" },
			stderr: "pipe",
		});

		const [output, error] = await Promise.all([
			new Response(running.stdout).text(),
			new Response(running.stderr).text(),
			running.exited,
		]);

		// A merge that stops at a conflict is what a test wants.
		if (running.exitCode !== 0 && !output.includes("CONFLICT"))
			throw new Error(`git ${parameters.join(" ")}: ${output}${error}`);

		return output.trim();
	};

	return {
		path,
		git,

		write: async (name, content) => {
			await mkdir(dirname(join(path, name)), { recursive: true });
			await Bun.write(join(path, name), content);
		},

		commit: async (message = "A commit") => {
			await git("add", "--all");
			await git("commit", "--quiet", "--allow-empty", "--message", message);
		},

		at: (name) => folderAt(join(path, name)),
	};
}

/** Runs `use` with a new folder. */
export async function withFolder<Value>(use: (folder: TestFolder) => Promise<Value>): Promise<Value> {
	// Git gives real paths, and the temporary folder of macOS is behind a link.
	const path = await realpath(await mkdtemp(join(tmpdir(), "jade-git-")));

	try {
		return await use(folderAt(path));
	} finally {
		await rm(path, { recursive: true, force: true });
	}
}

/** A repository on `main` with one commit, which has `files`. */
export async function repositoryAt(
	folder: TestFolder,
	files: Record<string, string | Uint8Array> = {},
): Promise<TestFolder> {
	await folder.git("init", "--quiet", "--initial-branch", "main");

	for (const [path, content] of Object.entries(files)) await folder.write(path, content);

	await folder.commit("First");

	return folder;
}

export function look(host: TestHost.TestHost, options: LookOptions) {
	return Effect.runPromise(host.look(options));
}

/** The files of a list in a short form: the change, the path, and the lines or `binary`. */
export function short(list: { readonly files: ReadonlyArray<File> } | undefined): string[] | undefined {
	return list?.files.map(({ change, path, oldPath, binary, linesAdded, linesRemoved }) => {
		const lines = binary ? "binary" : `+${linesAdded} -${linesRemoved}`;

		return `${change} ${oldPath === undefined ? "" : `${oldPath} > `}${path} ${lines}`;
	});
}

type File = {
	readonly change: string;
	readonly path: string;
	readonly oldPath?: string;
	readonly binary?: boolean;
	readonly linesAdded: number;
	readonly linesRemoved: number;
};
