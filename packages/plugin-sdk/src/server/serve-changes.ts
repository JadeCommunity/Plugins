import type { Answering } from "./answering.ts";
import type { ChangesView } from "./changes.ts";
import type * as changeEvents from "./generated/jade-host-change-events.d.ts";
import type * as host from "./generated/jade-host-changes.d.ts";
import type { Plugin } from "./plugin.ts";

import { Schema } from "effect";

import { Comparison } from "../contract/index.ts";

/** The module `jade:host/changes`, or what stands in for it in a test. */
export type HostChanges = {
	readonly answerLook: typeof host.answerLook;
	readonly answerFile: typeof host.answerFile;
	readonly fail: typeof host.fail;
};

/** What the host calls for a view of changes. */
export type ChangeEvents = Pick<typeof changeEvents, "onFile" | "onLook">;

const readComparison = Schema.decodeUnknownSync(Comparison);

/** Makes the functions that the host calls for a view of changes. */
export function serveChanges(plugin: Plugin, changes: HostChanges, { answer }: Answering): ChangeEvents {
	return {
		onLook: ({ number, session, folder, comparison, edited, files }) => {
			const look = { session, folder, comparison: readComparison(comparison), edited };

			answer(
				() => viewOf(plugin).look(look),
				({ marks, repositories }) => {
					changes.answerLook(number, JSON.stringify({ marks, repositories: files ? repositories : [] }));
				},
				(problem) => changes.fail(number, problem),
			);
		},

		onFile: ({ number, session, comparison, repository, path, oldPath }) => {
			const request = { session, comparison: readComparison(comparison), repository, path, oldPath };

			answer(
				() => viewOf(plugin).readFile(request),
				(content) => changes.answerFile(number, content),
				(problem) => changes.fail(number, problem),
			);
		},
	};
}

function viewOf({ changes }: Plugin): ChangesView {
	if (changes === undefined)
		throw new Error("plugin.toml declares a view of changes, and the plugin does not define it");

	return changes;
}
