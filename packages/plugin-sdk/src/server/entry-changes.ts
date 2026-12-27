import * as background from "jade:host/background-programs";
import * as changes from "jade:host/changes";
import { plugin } from "jade:plugin";

import { serveChanges } from "./serve-changes.ts";

export { agents, driver } from "./entry.ts";

/** What the host calls besides, in a plugin that has a view of changes. */
export const { programEvents, changeEvents } = serveChanges(plugin, background, changes);
