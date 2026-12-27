import type { ChangedRepository, ChangeMarks } from "./generated/session-model.ts";

/**
 * What a plugin says about the changes of a session.
 *
 * It is `ChangesAnswer` of `jade-protocol`, which the JSON Schema of Host leaves out as it does `AgentOffer`.
 */
export type ChangesAnswer = {
	/** What the list of the sessions shows. Left out for a session that works in no repository. */
	readonly marks?: ChangeMarks;

	/** The host keeps the first 100, and the first 1000 files of each list. */
	readonly repositories: ReadonlyArray<ChangedRepository>;
};
