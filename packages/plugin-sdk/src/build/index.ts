import type { BunPlugin } from "bun";
import { realpathSync } from "node:fs";
import { builtinModules } from "node:module";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import { Data, Effect } from "effect";

export { readableStack } from "./readable-stack.ts";

/** The only module that a `server.js` can import, as the README of `jade-runner` in Host says. */
const moduleOfTheHost = "jade:host/programs";

/**
 * The modules of the host, of Node and of Bun. The build looks at these alone: Bun leaves out less of the code that
 * nothing uses when a plugin of the build resolves every import, which made a bundle of 265 KB one of 384 KB.
 */
const modulesOfTheMachine = new RegExp(
	`^(?:(?:jade|node|bun):.*|bun|${builtinModules.map((name) => RegExp.escape(name)).join("|")})$`,
);

/** The name of the entry of the bundle, which exists only while it is built. */
const entryName = "jade-plugin-entry";

const runner = fileURLToPath(new URL("../server/runner.ts", import.meta.url));

/** An import that the runner of plugins cannot resolve. */
export type ForbiddenImport = {
	/** The module that is imported, such as `node:fs`. */
	readonly module: string;

	/** The file that imports it, as a path from the folder of the plugin. */
	readonly importer: string;
};

/** The plugin imports modules that do not exist where it runs, such as those of Node. */
export class ImportsForbidden extends Data.TaggedError("ImportsForbidden")<{
	readonly imports: ReadonlyArray<ForbiddenImport>;
}> {
	public override get message(): string {
		const lines = this.imports.map(({ module, importer }) => `- ${importer} imports ${module}`);

		return `A plugin runs without Node, Bun or a browser, so these modules do not exist there:\n${lines.join("\n")}`;
	}
}

/** Bun could not bundle the plugin. The message is that of Bun, with the place of each problem. */
export class BundleFailed extends Data.TaggedError("BundleFailed")<{ readonly message: string }> {}

/** The files that a build writes. */
export type ServerBundle = {
	/** The path of `server.js`. */
	readonly server: string;

	/** The path of its source map. The host does not take it, and `readableStack` reads a stack of the plugin with it. */
	readonly sourceMap: string;
};

/**
 * Bundles the server side of the plugin in `folder` into `dist/server.js`, with everything inside it.
 *
 * It takes the plugin from `src/server.ts`, which exports it as `plugin`. The bundle is not minified, so that a person can
 * read the lines of an error. A build that fails writes nothing.
 */
export const buildServer = Effect.fn("buildServer")(function* (folder: string) {
	const forbidden: ForbiddenImport[] = [];

	// Bun gives the files by their real path.
	const root = realpathSync(folder);

	const result = yield* Effect.promise(() => {
		return Bun.build({
			entrypoints: [entryName],
			format: "esm",
			naming: "server.js",
			plugins: [writeEntry(join(root, "src/server.ts")), findForbidden(root, forbidden)],
			sourcemap: "external",
			target: "browser",
			throw: false,
		});
	});

	if (forbidden.length > 0) return yield* new ImportsForbidden({ imports: forbidden });

	const code = result.outputs.find((output) => output.kind === "entry-point");
	const map = result.outputs.find((output) => output.kind === "sourcemap");

	if (code === undefined || map === undefined)
		return yield* new BundleFailed({ message: result.logs.map((log) => Bun.inspect(log)).join("\n") });

	const text = yield* Effect.promise(() => code.text());
	const left = importsLeft(text);

	if (left.length > 0) return yield* new ImportsForbidden({ imports: left });

	const bundle: ServerBundle = {
		server: join(folder, "dist/server.js"),
		sourceMap: join(folder, "dist/server.js.map"),
	};

	yield* Effect.promise(() => Promise.all([Bun.write(bundle.server, text), Bun.write(bundle.sourceMap, map)]));

	return bundle;
});

/**
 * Makes the entry of the bundle. It gives the runner what it calls, so that the plugin only exports its definition.
 *
 * The source map holds the text of the entry, so the paths of the machine stay out of it. Two builds of the same sources
 * then have the same bytes, wherever they are.
 */
function writeEntry(plugin: string): BunPlugin {
	const contents = `import { plugin } from "jade-plugin-entry/plugin";
import { run } from "jade-plugin-entry/runner";

export const { agents, driver } = run(plugin);
`;

	return {
		name: "jade-plugin-entry",
		setup: (build) => {
			build.onResolve({ filter: /^jade-plugin-entry$/ }, ({ path }) => ({ path, namespace: entryName }));
			build.onResolve({ filter: /^jade-plugin-entry\/plugin$/ }, () => ({ path: plugin }));
			build.onResolve({ filter: /^jade-plugin-entry\/runner$/ }, () => ({ path: runner }));
			build.onLoad({ filter: /.*/, namespace: entryName }, () => ({ contents, loader: "ts" }));
		},
	};
}

/**
 * Finds the imports of modules of Node and Bun. Bun would put a stand-in in the place of some of them for a browser, which
 * fails only when the plugin runs.
 */
function findForbidden(root: string, forbidden: ForbiddenImport[]): BunPlugin {
	return {
		name: "jade-forbidden-imports",
		setup: (build) => {
			build.onResolve({ filter: modulesOfTheMachine }, ({ path, importer }) => {
				if (path !== moduleOfTheHost) forbidden.push({ module: path, importer: relative(root, importer) });

				return { path, external: true };
			});
		},
	};
}

/** What a bundle still imports, whatever way it came into it. */
function importsLeft(code: string): ForbiddenImport[] {
	return new Bun.Transpiler({ loader: "js" })
		.scanImports(code)
		.flatMap(({ path }) => (path === moduleOfTheHost ? [] : [{ module: path, importer: "server.js" }]));
}
