import type { ToolInput, ToolRequest } from "../messages.ts";
import type { ToolCalls } from "./tool-calls.ts";
import type { PermissionOption } from "@jade/plugin-sdk/contract";

import { Session } from "@jade/plugin-sdk/server";
import { Effect, Option } from "effect";

import { allow, deny } from "../requests.ts";
import { permissionTitle } from "../tools/description.ts";
import { makeEntries } from "./entries.ts";

/** The requests of Claude Code for the permission to use a tool. */
export type Permissions = Effect.Success<ReturnType<typeof makePermissions>>;

type PendingRequest = { readonly input: ToolInput; readonly toolCall: string | undefined };

const permissionOptions: ReadonlyArray<PermissionOption> = [
	{ identifier: "allow", name: "Allow", kind: "allowOnce" },
	{ identifier: "reject", name: "Reject", kind: "rejectOnce" },
];

/** Makes the requests for permission of a session. Each one waits for the person, and nothing else answers it (D-0034). */
export const makePermissions = Effect.fnUntraced(function* (toolCalls: ToolCalls) {
	const session = yield* Session;
	const pending = yield* makeEntries<PendingRequest>();

	return {
		/** Asks the person. */
		ask: Effect.fnUntraced(function* (request: string, { tool_name: name, tool_use_id, input = null }: ToolRequest) {
			const toolCall = tool_use_id ?? undefined;

			if (toolCall !== undefined) yield* toolCalls.onPermission(toolCall, "waits");

			yield* session.askPermission({
				identifier: request,
				toolCall,
				title: permissionTitle(name, input),
				options: permissionOptions,
			});

			yield* pending.set(request, { input, toolCall });
		}),

		/** Gives Claude Code the answer of the person. */
		answer: Effect.fnUntraced(function* ({ request, option }: { request: string; option: string }) {
			if (!permissionOptions.some(({ identifier }) => identifier === option)) return;

			const asked = yield* pending.take(request);

			if (Option.isNone(asked)) return;

			const { input, toolCall } = asked.value;
			const allowed = option === "allow";

			yield* session.send(allowed ? allow(request, input) : deny(request, "The person refused this request."));

			if (toolCall !== undefined) yield* toolCalls.onPermission(toolCall, allowed ? "allowed" : "refused");
		}),

		/** Forgets the requests of the turn. The host cancels them. */
		close: pending.clear,
	};
});
