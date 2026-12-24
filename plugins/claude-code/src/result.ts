import type { MessageOf } from "./messages.ts";
import type { StopReason, Usage } from "@jade/plugin-sdk/contract";

type Result = MessageOf<"result">;

const limitStopReasons = new Set(["max_tokens", "model_context_window_exceeded"]);
const limitTerminalReasons = new Set(["max_turns", "blocking_limit", "prompt_too_long"]);
const limitSubtypes = new Set(["error_max_turns", "error_max_budget_usd"]);

/** Why the turn ended, or nothing for a turn that failed without a reason that Claude Code tells. */
export function stopReasonOf(result: Result): StopReason | undefined {
	const terminalReason = result.terminal_reason ?? "";
	const stopReason = result.stop_reason ?? "";

	if (terminalReason === "aborted_streaming" || terminalReason === "aborted_tools") return "cancelled";

	if (stopReason === "refusal") return "refused";

	const reachedLimit =
		limitStopReasons.has(stopReason) ||
		limitTerminalReasons.has(terminalReason) ||
		limitSubtypes.has(result.subtype ?? "");

	if (reachedLimit) return "limitReached";

	return result.is_error === true ? undefined : "turnEnded";
}

/** What the session used so far, or nothing when Claude Code says nothing about it. */
export function usageOf(result: Result, usedTokens: number | undefined): Usage | undefined {
	const windows = Object.values(result.modelUsage ?? {}).flatMap(({ contextWindow }) => contextWindow ?? []);
	const contextWindow = windows.length === 0 ? undefined : Math.max(...windows);
	const cost = result.total_cost_usd == null ? undefined : { amount: result.total_cost_usd, currency: "USD" };

	if (usedTokens === undefined && contextWindow === undefined && cost === undefined) return undefined;

	return { usedTokens, contextWindow, cost };
}
