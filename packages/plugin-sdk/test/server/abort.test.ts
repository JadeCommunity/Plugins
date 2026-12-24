import { expect, test } from "bun:test";

import { Controller } from "../../src/server/abort.ts";

test("a signal aborts once, with its first reason, and calls each listener once", () => {
	const controller = new Controller();
	const reason = new Error("stopped");
	const calls: string[] = [];
	const removed = () => calls.push("removed");

	controller.signal.addEventListener("abort", () => calls.push("kept"));
	controller.signal.addEventListener("abort", removed);
	controller.signal.removeEventListener("abort", removed);

	controller.signal.throwIfAborted();
	controller.abort(reason);
	controller.abort(new Error("again"));

	expect(calls).toEqual(["kept"]);
	expect(controller.signal).toMatchObject({ aborted: true, reason });
	expect(() => controller.signal.throwIfAborted()).toThrow(reason);
});
