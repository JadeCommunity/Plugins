import * as background from "jade:host/background-programs";
import * as changes from "jade:host/changes";
import { plugin } from "jade:plugin";

import { makeAnswering } from "./answering.ts";
import { serveChanges } from "./serve-changes.ts";

export { agents, driver } from "./entry.ts";

const answering = makeAnswering(background);

/** What the host calls besides, in a plugin that has a view of changes. */
export const { programEvents } = answering;
export const changeEvents = serveChanges(plugin, changes, answering);
