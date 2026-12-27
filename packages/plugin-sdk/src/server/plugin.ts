import type { Agent } from "./agent.ts";
import type { ChangesView } from "./changes.ts";
import type { Worktrees } from "./worktrees.ts";

/** The server side of a plugin. */
export type Plugin = {
	readonly agents: ReadonlyMap<string, Agent>;
	readonly changes?: ChangesView | undefined;
	readonly worktrees?: Worktrees | undefined;
};

/** Defines the server side of a plugin. The module `src/server.ts` exports the result as `plugin`. */
export function make(definition: {
	/** The agents that `plugin.toml` declares. */
	readonly agents?: ReadonlyArray<Agent>;

	/** The view of changes that `plugin.toml` declares. The build then needs `serverConfiguration({ changes: true })`. */
	readonly changes?: ChangesView;

	/** What the plugin knows about repositories. The build then needs `serverConfiguration({ worktrees: true })`. */
	readonly worktrees?: Worktrees;
}): Plugin {
	const { agents = [], changes, worktrees } = definition;

	return { agents: new Map(agents.map((agent) => [agent.identifier, agent])), changes, worktrees };
}
