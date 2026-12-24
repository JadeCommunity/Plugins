/** Something that the runner waits for, which here is always a moment. */
class Pollable {
	readonly #due: number;

	public constructor(milliseconds: number) {
		this.#due = performance.now() + milliseconds;
	}

	public get remaining(): number {
		return Math.max(0, this.#due - performance.now());
	}

	public ready(): boolean {
		return this.remaining === 0;
	}

	public block(): void {
		Bun.sleepSync(this.remaining);
	}
}

/** A stream of the runner. It writes only when it panics. */
class OutputStream {
	public checkWrite(): bigint {
		return 4096n;
	}

	public write(bytes: Uint8Array): void {
		process.stderr.write(bytes);
	}

	public blockingWriteAndFlush(bytes: Uint8Array): void {
		process.stderr.write(bytes);
	}

	public blockingFlush(): void {}

	public subscribe(): Pollable {
		return new Pollable(0);
	}
}

/** A resource that the runner names and never gets. */
class Absent {
	public readonly absent = true;
}

function exit(): never {
	throw new Error("the runner ended");
}

/**
 * What the runner imports of WASI, which the host links with no authority (D-0055): a clock, random numbers, and neither
 * files nor an environment. `now` is the time of the wall clock.
 */
export function wasi(now: () => number) {
	const instant = () => BigInt(Bun.nanoseconds());
	const after = (nanoseconds: bigint) => new Pollable(Number(nanoseconds) / 1_000_000);

	return {
		"wasi:cli/environment": { getEnvironment: () => [] },
		"wasi:cli/exit": { exit, exitWithCode: exit },
		"wasi:cli/stderr": { getStderr: () => new OutputStream() },
		"wasi:cli/stdin": { getStdin: () => new Absent() },
		"wasi:cli/stdout": { getStdout: () => new OutputStream() },
		"wasi:cli/terminal-input": { TerminalInput: Absent },
		"wasi:cli/terminal-output": { TerminalOutput: Absent },
		"wasi:cli/terminal-stderr": { getTerminalStderr: () => undefined },
		"wasi:cli/terminal-stdin": { getTerminalStdin: () => undefined },
		"wasi:cli/terminal-stdout": { getTerminalStdout: () => undefined },
		"wasi:clocks/monotonic-clock": {
			now: instant,
			subscribeDuration: after,
			subscribeInstant: (when: bigint) => after(when - instant()),
		},
		"wasi:clocks/wall-clock": {
			now: () => ({ seconds: BigInt(Math.floor(now() / 1000)), nanoseconds: Math.floor((now() % 1000) * 1_000_000) }),
		},
		"wasi:filesystem/preopens": { getDirectories: () => [] },
		"wasi:filesystem/types": { Descriptor: Absent },
		"wasi:io/error": { Error: Absent },
		"wasi:io/poll": {
			Pollable,
			poll: (pollables: Pollable[]) => {
				Bun.sleepSync(Math.min(...pollables.map((pollable) => pollable.remaining)));

				return new Uint32Array(pollables.flatMap((pollable, index) => (pollable.ready() ? [index] : [])));
			},
		},
		"wasi:io/streams": { InputStream: Absent, OutputStream },
		"wasi:random/insecure-seed": { insecureSeed: () => [1n, 2n] },
		"wasi:random/random": {
			getRandomBytes: (count: bigint) => crypto.getRandomValues(new Uint8Array(Number(count))),
		},
	};
}
