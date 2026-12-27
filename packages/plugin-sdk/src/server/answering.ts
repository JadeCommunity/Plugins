import type { BackgroundPrograms as Service } from "./background.ts";
import type * as programEvents from "./generated/jade-host-program-events.d.ts";
import type { HostBackgroundPrograms } from "./make-background.ts";

import { Cause, Context, Effect, Exit, Logger, Option, Scheduler } from "effect";

import { BackgroundPrograms } from "./background.ts";
import { pluginLogger } from "./log.ts";
import { makeBackgroundPrograms } from "./make-background.ts";

/** How a plugin answers the questions of the host that wait for programs. */
export type Answering = {
	/** What the host calls when a program ended. */
	readonly programEvents: Pick<typeof programEvents, "onEnded">;

	/** Runs the answer to a question, and gives it to the host or says why there is none. */
	readonly answer: <Value>(
		question: () => Effect.Effect<Value, Error, Service>,
		give: (value: Value) => void,
		fail: (problem: string) => void,
	) => void;
};

/**
 * Makes what the questions of the host share.
 *
 * A question starts a fiber that outlives its call, because its programs end in later ones. Code of a plugin runs only
 * during a call, and a call ends once no microtask is left. So these fibers wait on microtasks alone: with the timers of
 * the usual scheduler, a fiber would stop at its next pause until the host calls again.
 */
export function makeAnswering(
	background: HostBackgroundPrograms,
	overrides: Context.Context<never> = Context.empty(),
): Answering {
	const { service, onEnded } = makeBackgroundPrograms(background);

	const context = Context.make(Logger.CurrentLoggers, new Set([pluginLogger])).pipe(
		Context.add(Scheduler.Scheduler, new Scheduler.MixedScheduler("async", runSoon)),
		Context.add(BackgroundPrograms, service),
		Context.merge(overrides),
	);

	const run = Effect.runForkWith(context);

	return {
		programEvents: { onEnded },

		answer: (question, give, fail) => {
			const fiber = run(Effect.suspend(question).pipe(Effect.tapDefect(Effect.logError)));

			fiber.addObserver((exit) => {
				if (Exit.isSuccess(exit)) give(exit.value);
				else fail(problemOf(exit.cause));
			});
		},
	};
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
