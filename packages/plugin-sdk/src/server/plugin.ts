import type { Agent } from "./agent.ts";

/** The server side of a plugin. */
export type Plugin = {
	readonly agents: ReadonlyMap<string, Agent>;
};

/** Defines the server side of a plugin. The module `src/server.ts` exports the result as `plugin`. */
export function make(definition: {
	/** The agents that `plugin.toml` declares. */
	readonly agents: ReadonlyArray<Agent>;
}): Plugin {
	return { agents: new Map(definition.agents.map((agent) => [agent.identifier, agent])) };
}
