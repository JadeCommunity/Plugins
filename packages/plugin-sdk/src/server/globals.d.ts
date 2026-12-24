/**
 * The globals of the runner of plugins, besides those of ECMAScript. `tsconfig.plugin.json` gives them to a plugin, so
 * that a global of Node, Bun or a browser does not compile.
 *
 * The runner has no `AbortController`. The SDK adds one, because Effect needs it (see `abort.ts`).
 */

type TimerIdentifier = number;

declare function setTimeout<Arguments extends unknown[]>(
	callback: (...values: Arguments) => void,
	milliseconds?: number,
	...values: Arguments
): TimerIdentifier;

declare function setInterval<Arguments extends unknown[]>(
	callback: (...values: Arguments) => void,
	milliseconds?: number,
	...values: Arguments
): TimerIdentifier;

declare function clearTimeout(timer?: TimerIdentifier): void;
declare function clearInterval(timer?: TimerIdentifier): void;
declare function queueMicrotask(callback: () => void): void;

/** Writes to the log of the plugin. In Effect, use `Effect.log`. */
declare const console: Record<
	"debug" | "trace" | "log" | "info" | "warn" | "error" | "group" | "groupCollapsed",
	(...values: unknown[]) => void
> & { groupEnd(): void };

declare const performance: { now(): number };

declare function atob(text: string): string;
declare function btoa(text: string): string;

declare class TextEncoder {
	encode(text?: string): Uint8Array;
}

declare class TextDecoder {
	constructor(encoding?: "utf-8", options?: { fatal?: boolean; ignoreBOM?: boolean });
	decode(bytes?: Uint8Array | ArrayBuffer, options?: { stream?: boolean }): string;
}

declare class DOMException extends Error {
	constructor(message?: string, name?: string);
}

type AbortListener = () => void;

interface AbortSignal {
	readonly aborted: boolean;
	readonly reason: unknown;
	addEventListener(type: "abort", listener: AbortListener, options?: { once?: boolean }): void;
	removeEventListener(type: "abort", listener: AbortListener): void;
	throwIfAborted(): void;
}

interface AbortController {
	readonly signal: AbortSignal;
	abort(reason?: Error): void;
}
