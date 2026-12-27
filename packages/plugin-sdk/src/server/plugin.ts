import type { Agent } from "./agent.ts";
import type { ChangesView } from "./changes.ts";

/** The server side of a plugin. */
export type Plugin = {
	readonly agents: ReadonlyMap<string, Agent>;
	readonly changes?: ChangesView | undefined;
};

/** Defines the server side of a plugin. The module `src/server.ts` exports the result as `plugin`. */
export function make(definition: {
	/** The agents that `plugin.toml` declares. */
	readonly agents?: ReadonlyArray<Agent>;

	/** The view of changes that `plugin.toml` declares. The build then needs `serverConfiguration({ changes: true })`. */
	readonly changes?: ChangesView;
}): Plugin {
	const { agents = [], changes } = definition;

	return { agents: new Map(agents.map((agent) => [agent.identifier, agent])), changes };
}
