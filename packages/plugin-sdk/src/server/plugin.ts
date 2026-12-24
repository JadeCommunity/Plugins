import type { Agent } from "./agent.ts";

/** The server side of a plugin. */
export type Plugin = {
	readonly agents: ReadonlyMap<string, Agent>;
};

/** Defines the server side of a plugin. Its module exports the result as the default. */
export function make(definition: {
	/** The agents that `plugin.toml` declares. */
	readonly agents: ReadonlyArray<Agent>;
}): Plugin {
	return { agents: new Map(definition.agents.map((agent) => [agent.identifier, agent])) };
}
