import type { BackgroundPrograms as Service } from "./background.ts";
import type { ChangesView } from "./changes.ts";
import type * as changeEvents from "./generated/jade-host-change-events.d.ts";
import type * as host from "./generated/jade-host-changes.d.ts";
import type * as programEvents from "./generated/jade-host-program-events.d.ts";
import type { HostBackgroundPrograms } from "./make-background.ts";
import type { Plugin } from "./plugin.ts";

import { Cause, Context, Effect, Exit, Logger, Option, Scheduler, Schema } from "effect";

import { Comparison } from "../contract/index.ts";
import { BackgroundPrograms } from "./background.ts";
import { pluginLogger } from "./log.ts";
import { makeBackgroundPrograms } from "./make-background.ts";

/** The module `jade:host/changes`, or what stands in for it in a test. */
export type HostChanges = {
	readonly answerLook: typeof host.answerLook;
	readonly answerFile: typeof host.answerFile;
	readonly fail: typeof host.fail;
};

/** What the `server.js` of a plugin with a view of changes exports besides the rest. */
export type ChangesServer = {
	readonly programEvents: Pick<typeof programEvents, "onEnded">;
	readonly changeEvents: Pick<typeof changeEvents, "onFile" | "onLook">;
};

const readComparison = Schema.decodeUnknownSync(Comparison);

/**
 * Makes the functions that the host calls for a view of changes.
 *
 * A question starts a fiber that outlives its call, because its programs end in later ones. Code of a plugin runs only
 * during a call, and a call ends once no microtask is left. So these fibers wait on microtasks alone: with the timers of
 * the usual scheduler, a fiber would stop at its next pause until the host calls again.
 */
export function serveChanges(
	plugin: Plugin,
	background: HostBackgroundPrograms,
	changes: HostChanges,
	overrides: Context.Context<never> = Context.empty(),
): ChangesServer {
	const { service, onEnded } = makeBackgroundPrograms(background);

	const context = Context.make(Logger.CurrentLoggers, new Set([pluginLogger])).pipe(
		Context.add(Scheduler.Scheduler, new Scheduler.MixedScheduler("async", runSoon)),
		Context.add(BackgroundPrograms, service),
		Context.merge(overrides),
	);

	const run = Effect.runForkWith(context);

	/** Runs the answer to the question `number`, and gives it to the host or says why there is none. */
	const answer = <Value>(
		number: number,
		question: (view: ChangesView) => Effect.Effect<Value, Error, Service>,
		give: (value: Value) => void,
	) => {
		const fiber = run(Effect.suspend(() => question(viewOf(plugin))).pipe(Effect.tapDefect(Effect.logError)));

		fiber.addObserver((exit) => {
			if (Exit.isSuccess(exit)) give(exit.value);
			else changes.fail(number, problemOf(exit.cause));
		});
	};

	return {
		programEvents: { onEnded },

		changeEvents: {
			onLook: ({ number, session, folder, comparison, edited, files }) => {
				const look = { session, folder, comparison: readComparison(comparison), edited };

				answer(
					number,
					(view) => view.look(look),
					({ marks, repositories }) => {
						changes.answerLook(number, JSON.stringify({ marks, repositories: files ? repositories : [] }));
					},
				);
			},

			onFile: ({ number, session, comparison, repository, path, oldPath }) => {
				const request = { session, comparison: readComparison(comparison), repository, path, oldPath };

				answer(
					number,
					(view) => view.readFile(request),
					(content) => changes.answerFile(number, content),
				);
			},
		},
	};
}

function viewOf({ changes }: Plugin): ChangesView {
	if (changes === undefined)
		throw new Error("plugin.toml declares a view of changes, and the plugin does not define it");

	return changes;
}

function problemOf(cause: Cause.Cause<Error>): string {
	const error = Option.getOrElse(Cause.findErrorOption(cause), () => Cause.squash(cause));

	return error instanceof Error ? error.message : String(error);
}

/** Runs a task once the code that runs now is done, in the same call of the host. */
function runSoon(task: () => void): () => void {
	let isCancelled = false;

	queueMicrotask(() => {
		if (!isCancelled) task();
	});

	return () => {
		isCancelled = true;
	};
}
