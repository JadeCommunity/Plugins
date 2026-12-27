import { fileURLToPath } from "node:url";

import { Effect, Schema } from "effect";

const root = fileURLToPath(new URL("../../", import.meta.url));

/** What an agent of a `plugin.toml` says about its files. */
const Agent = Schema.Struct({
	icon: Schema.optionalKey(Schema.String),
	files: Schema.optionalKey(Schema.Array(Schema.String)),
});

/** What a view of a `plugin.toml` says about its files. */
const View = Schema.Struct({ icon: Schema.optionalKey(Schema.String) });

/** What a `plugin.toml` says about its files. The host reads the rest, and refuses what it does not know. */
const Manifest = Schema.Struct({
	identifier: Schema.String,
	version: Schema.String,
	server: Schema.optionalKey(Schema.String),
	themes: Schema.optionalKey(Schema.Array(Schema.String)),
	agents: Schema.optionalKey(Schema.Array(Agent)),
	views: Schema.optionalKey(Schema.Array(View)),
});

/** A default plugin of this repository. */
export type DefaultPlugin = {
	/** Its folder, with a slash at the end. */
	readonly folder: string;

	readonly identifier: string;

	/** Whether it has code, which its build bundles into `dist/`. */
	readonly hasServer: boolean;

	/** The files that the host reads, as paths in the folder: `plugin.toml` and those that it names. */
	readonly files: ReadonlyArray<string>;
};

/** The default plugins do not all have the same version. */
export class VersionsDiffer extends Schema.TaggedError<VersionsDiffer>()("VersionsDiffer", {
	versions: Schema.Array(Schema.String),
}) {
	public override get message(): string {
		return `The default plugins are released together, so each plugin.toml has the same version, and not ${this.versions.join(", ")}`;
	}
}

/** The default plugins, which are every plugin in `plugins/`, with the version that they have in common. */
export const readPlugins = Effect.gen(function* () {
	const paths = [...new Bun.Glob("plugins/*/plugin.toml").scanSync(root)].toSorted();

	const found = yield* Effect.forEach(paths, (path) => {
		return Effect.gen(function* () {
			const text = yield* Effect.promise(() => Bun.file(`${root}${path}`).text());
			const manifest = yield* Schema.decodeUnknownEffect(Manifest)(Bun.TOML.parse(text)).pipe(Effect.orDie);
			const { identifier, version, server, themes = [], agents = [], views = [] } = manifest;
			const filesOfAgents = agents.flatMap(({ icon, files = [] }) => [icon, ...files]);
			const named = [server, ...themes, ...filesOfAgents, ...views.map(({ icon }) => icon)].filter(
				(file) => file !== undefined,
			);

			const plugin: DefaultPlugin = {
				folder: `${root}${path.slice(0, -"plugin.toml".length)}`,
				identifier,
				hasServer: server !== undefined,
				files: [...new Set(["plugin.toml", ...named])].toSorted(),
			};

			return { plugin, version };
		});
	});

	const versions = [...new Set(found.map(({ version }) => version))];
	const [version] = versions;

	if (version === undefined || versions.length > 1) return yield* new VersionsDiffer({ versions });

	return { version, plugins: found.map(({ plugin }) => plugin) };
});
