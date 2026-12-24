import { Agent, Plugin } from "@jade/plugin-sdk/server";

import { detect } from "./detection.ts";
import { PiMessage } from "./messages.ts";
import { offer } from "./offer.ts";
import { openSession } from "./session/index.ts";

const pi = Agent.make({ identifier: "pi", message: PiMessage }, { detect, session: openSession, offer });

export const plugin = Plugin.make({ agents: [pi] });
