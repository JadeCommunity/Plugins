import * as background from "jade:host/background-programs";
import * as changes from "jade:host/changes";
import * as worktrees from "jade:host/worktrees";
import { plugin } from "jade:plugin";

import { makeAnswering } from "./answering.ts";
import { serveChanges } from "./serve-changes.ts";
import { serveWorktrees } from "./serve-worktrees.ts";

export { agents, driver } from "./entry.ts";

const answering = makeAnswering(background);

/** What the host calls besides, in a plugin that has a view of changes and knows repositories. */
export const { programEvents } = answering;
export const changeEvents = serveChanges(plugin, changes, answering);
export const worktreeEvents = serveWorktrees(plugin, worktrees, answering);
