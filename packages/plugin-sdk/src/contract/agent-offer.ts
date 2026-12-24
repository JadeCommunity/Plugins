import type { AgentModel, ConfigurationOptionChoice } from "./generated/session-model.ts";

/**
 * What an agent offers for a new session.
 *
 * It is `AgentOffer` of `jade-protocol`. The JSON Schema of Host leaves it out, because no message to a client holds it,
 * so it is written here by hand.
 */
export type AgentOffer = {
	/** The models, in the order of the agent. */
	readonly models: ReadonlyArray<AgentModel>;

	/** The permission modes that a session can start in, in the order of the agent. */
	readonly modes?: ReadonlyArray<ConfigurationOptionChoice>;

	/** The value, among `modes`, of the mode that a session starts in when the person picks none. */
	readonly defaultMode?: string;
};
