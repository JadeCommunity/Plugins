import type { ReadFileOptions } from "@jade/plugin-sdk/test";

import { expect, test } from "bun:test";

import { Effect } from "effect";

import { hostInBun, look, places, repositoryAt, withFolder } from "./support.ts";

for (const [place, makeHost] of Object.entries(places)) {
	test(`the change of one file, in ${place}`, async () => {
		await withFolder(async (folder) => {
			const binary = new Uint8Array([0, 1, 2]);
			const repository = await repositoryAt(folder, {
				"changed.txt": "one\n",
				"old.txt": "the\nsame\ncontent\nhere\n",
				"picture.png": binary,
				"same.txt": "one\n",
				"large.txt": "one\n",
			});

			// What a person sets for their own patches does not change these.
			for (const [name, value] of [
				["color.ui", "always"],
				["diff.noprefix", "true"],
			] as const)
				await repository.git("config", name, value);

			await repository.write("changed.txt", "Binary files a and b differ\n");
			await repository.git("mv", "old.txt", "new [1].txt");
			await repository.write("new [1].txt", "the\nsame\ncontent\nthere\n");
			await repository.write("picture.png", new Uint8Array([...binary, 3]));
			await repository.write("untracked ação.txt", "one\n");
			await repository.write("untracked.png", binary);
			await repository.write("large.txt", "a line of some length\n".repeat(250_000));

			const host = await makeHost();
			const read = (options: Omit<ReadFileOptions, "repository">) => {
				return Effect.runPromise(host.readFile({ repository: repository.path, ...options }));
			};

			// The first answers come without a list before them, as after the plugin lost its instance.
			expect(await read({ path: "changed.txt" })).toEqual({
				patch: expect.stringMatching(
					/^diff --git a\/changed.txt b\/changed.txt\n(.*\n)+-one\n\+Binary files a and b differ\n$/,
				),
			});

			await look(host, { folder: repository.path });

			expect(await read({ path: "new [1].txt", oldPath: "old.txt" })).toEqual({
				patch: expect.stringMatching(/rename from old.txt\nrename to new \[1\].txt\n(.*\n)+-here\n\+there\n$/),
			});

			expect(await read({ path: "untracked ação.txt" })).toEqual({
				patch: expect.stringMatching(/new file mode(.*\n)+\+one\n$/),
			});
			expect(await read({ path: "picture.png" })).toBe("binary");
			expect(await read({ path: "untracked.png" })).toBe("binary");
			expect(await read({ path: "large.txt" })).toBe("too-large");
			expect(await read({ path: "same.txt" })).toBe("gone");
			expect(await read({ path: "missing.txt" })).toBe("gone");
		});
	});
}

test("the change of a file in a folder that is gone is gone", async () => {
	const host = hostInBun();

	expect(await Effect.runPromise(host.readFile({ repository: "/nowhere", path: "file.txt" }))).toBe("gone");
});
