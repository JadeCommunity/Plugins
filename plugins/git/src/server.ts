import { Plugin } from "@jade/plugin-sdk/server";

import { makeChangesView } from "./changes-view.ts";
import { worktrees } from "./worktrees.ts";

export const plugin = Plugin.make({ changes: makeChangesView(), worktrees });
