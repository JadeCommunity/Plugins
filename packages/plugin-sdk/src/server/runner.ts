import type { Plugin } from "./plugin.ts";
import type { Server } from "./serve.ts";

import * as programs from "jade:host/programs";

import { installAbortController } from "./abort.ts";
import { serve } from "./serve.ts";

/** Makes the exports of a `server.js`. The build writes the call, so that a plugin does not see how the host calls it. */
export function run(plugin: Plugin): Server {
	installAbortController();

	return serve(plugin, programs);
}
