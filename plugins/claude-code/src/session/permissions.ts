import type { ToolInput, ToolRequest } from "../messages.ts";
import type { PermissionOption } from "@jade/plugin-sdk/contract";

import { Session } from "@jade/plugin-sdk/server";
import { Context, Effect, Layer } from "effect";

import { allow, deny } from "../requests.ts";
import { permissionTitle } from "../tools/description.ts";
import { ToolCalls } from "./tool-calls.ts";

const permissionOptions: ReadonlyArray<PermissionOption> = [
	{ identifier: "allow", name: "Allow", kind: "allowOnce" },
	{ identifier: "reject", name: "Reject", kind: "rejectOnce" },
];

/**
 * The requests of Claude Code for the permission to use a tool. Each one waits for the person, and nothing else answers it
 * (D-0034).
 */
export class Permissions extends Context.Service<
	Permissions,
	{
		/** Asks the person. */
		readonly ask: (request: string, tool: ToolRequest) => Effect.Effect<void>;

		/** Gives Claude Code the answer of the person. */
		readonly answer: (answer: { readonly request: string; readonly option: string }) => Effect.Effect<void>;

		/** Forgets the requests of the turn. The host cancels them. */
		readonly close: Effect.Effect<void>;
	}
>()("@jade/claude-code/session/Permissions") {
	public static readonly layer = Layer.effect(
		Permissions,
		Effect.gen(function* () {
			const session = yield* Session;
			const toolCalls = yield* ToolCalls;
			const pending = new Map<string, { readonly input: ToolInput; readonly toolCall: string | undefined }>();

			return Permissions.of({
				ask: Effect.fnUntraced(function* (request, { tool_name: name, tool_use_id, input = null }) {
					const toolCall = tool_use_id ?? undefined;

					if (toolCall !== undefined) yield* toolCalls.onPermission(toolCall, "waits");

					yield* session.askPermission({
						identifier: request,
						toolCall,
						title: permissionTitle(name, input),
						options: permissionOptions,
					});

					pending.set(request, { input, toolCall });
				}),

				answer: Effect.fnUntraced(function* ({ request, option }) {
					const asked = pending.get(request);

					if (asked === undefined || !permissionOptions.some(({ identifier }) => identifier === option)) return;

					pending.delete(request);

					const { input, toolCall } = asked;
					const allowed = option === "allow";

					yield* session.send(allowed ? allow(request, input) : deny(request, "The person refused this request."));

					if (toolCall !== undefined) yield* toolCalls.onPermission(toolCall, allowed ? "allowed" : "refused");
				}),

				close: Effect.sync(() => pending.clear()),
			});
		}),
	);
}
