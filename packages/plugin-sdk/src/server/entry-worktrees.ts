import * as background from "jade:host/background-programs";
import * as worktrees from "jade:host/worktrees";
import { plugin } from "jade:plugin";

import { makeAnswering } from "./answering.ts";
import { serveWorktrees } from "./serve-worktrees.ts";

export { agents, driver } from "./entry.ts";

const answering = makeAnswering(background);

/** What the host calls besides, in a plugin that knows repositories. */
export const { programEvents } = answering;
export const worktreeEvents = serveWorktrees(plugin, worktrees, answering);
