import * as programs from "jade:host/programs";
import { plugin } from "jade:plugin";

import { installAbortController } from "./abort.ts";
import { serve } from "./serve.ts";

installAbortController();

/** What the host calls. The build starts here, so that a plugin only exports its definition. */
export const { agents, driver } = serve(plugin, programs);
