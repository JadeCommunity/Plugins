import { Agent, Plugin } from "@jade/plugin-sdk/server";

import { detect } from "./detection.ts";
import { ClaudeMessage } from "./messages.ts";
import { offer } from "./offer.ts";
import { openSession } from "./session/index.ts";

const claudeCode = Agent.make(
	{ identifier: "claude-code", message: ClaudeMessage },
	{ detect, session: openSession, offer },
);

export const plugin = Plugin.make({ agents: [claudeCode] });
