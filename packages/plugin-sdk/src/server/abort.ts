type AbortListener = () => void;

class Signal {
	public aborted = false;

	public reason: Error | undefined = undefined;

	readonly #listeners = new Set<AbortListener>();

	public addEventListener(_type: "abort", listener: AbortListener): void {
		if (!this.aborted) this.#listeners.add(listener);
	}

	public removeEventListener(_type: "abort", listener: AbortListener): void {
		this.#listeners.delete(listener);
	}

	public throwIfAborted(): void {
		if (this.aborted) throw this.reason;
	}

	public abort(reason: Error): void {
		if (this.aborted) return;

		this.aborted = true;
		this.reason = reason;

		const listeners = [...this.#listeners];
		this.#listeners.clear();

		for (const listener of listeners) listener();
	}
}

/** Exported for its test, because Bun has an `AbortController` of its own. */
export class Controller {
	public readonly signal = new Signal();

	public abort(reason: Error = new DOMException("The operation was aborted", "AbortError")): void {
		this.signal.abort(reason);
	}
}

/**
 * Adds the global `AbortController`, which the runner of plugins does not have.
 *
 * `Effect.tryPromise` makes one when its function takes the signal, and would throw a `ReferenceError` without it. This
 * one does what Effect uses: the signal aborts once, with a reason, and calls its listeners.
 */
export function installAbortController(): void {
	if (!("AbortController" in globalThis)) Object.assign(globalThis, { AbortController: Controller });
}
