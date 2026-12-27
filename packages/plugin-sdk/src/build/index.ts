import type { Rolldown, UserConfig } from "tsdown";

import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

export { readableStack } from "./readable-stack.ts";

/** The only modules that a `server.js` can import, as the README of `jade-runner` in Host says. */
const modulesOfTheHost = [
	"jade:host/programs",
	"jade:host/background-programs",
	"jade:host/changes",
	"jade:host/worktrees",
];

/** What a plugin has besides its agents. The bundle has the functions that the host calls for it. */
export type ServerParts = {
	/** A view of changes. */
	readonly changes?: boolean;

	/** What the plugin knows about repositories and their worktrees. */
	readonly worktrees?: boolean;
};

/**
 * The configuration of tsdown that bundles the server side of a plugin into `dist/server.js`, with everything inside it.
 *
 * It takes the plugin from `src/server.ts`, which exports it as `plugin`. The bundle is not minified, so that a person can
 * read the lines of an error, and `dist/server.js.map` has the lines of the sources for `readableStack`. The same sources
 * give the same bytes on every machine and in every folder.
 *
 * A plugin with a view of changes says so with `changes`, and one that knows repositories with `worktrees`.
 *
 * @example
 * // tsdown.config.ts
 * export default serverConfiguration();
 */
export function serverConfiguration({ changes = false, worktrees = false }: ServerParts = {}): UserConfig {
	const parts = ["entry", ...(changes ? ["changes"] : []), ...(worktrees ? ["worktrees"] : [])];
	const entry = `../server/${parts.join("-")}.ts`;

	return {
		entry: { server: fileURLToPath(new URL(entry, import.meta.url)) },
		platform: "neutral",
		dts: false,
		sourcemap: "hidden",
		deps: { alwaysBundle: [/^(?!jade:)/], neverBundle: modulesOfTheHost, onlyBundle: false },
		plugins: [jadePlugin()],
		outputOptions: { codeSplitting: false, comments: false, entryFileNames: "server.js" },
	};
}

/** Finds the plugin that the entry of the SDK serves, and fails the build when the runner could not load the result. */
function jadePlugin(): Rolldown.Plugin {
	let folder = "";

	return {
		name: "jade-plugin",

		buildStart: ({ cwd }) => {
			folder = cwd;
		},

		resolveId: (id) => (id === "jade:plugin" ? join(folder, "src/server.ts") : undefined),

		generateBundle() {
			// A module without code is one that Rolldown did not find, and left as an import.
			const isMissing = (id: string) => !modulesOfTheHost.includes(id) && this.getModuleInfo(id)?.code === null;

			const lines = [...this.getModuleIds()].flatMap((importer) => {
				const { importedIds = [], dynamicallyImportedIds = [] } = this.getModuleInfo(importer) ?? {};
				const missing = [...importedIds, ...dynamicallyImportedIds].filter(isMissing);

				return missing.map((id) => `- ${relative(folder, importer)} imports ${id}`);
			});

			if (lines.length > 0)
				this.error(
					`A plugin runs without Node, Bun or a browser, so these modules do not exist there:\n${lines.sort().join("\n")}`,
				);
		},
	};
}
