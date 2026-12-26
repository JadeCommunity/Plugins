import { WASIShim } from "@bytecodealliance/preview2-shim/instantiation";

function exit(): never {
	throw new Error("the runner ended");
}

/**
 * What the runner imports of WASI, which the host links with no authority (D-0055): a clock, random numbers, and neither
 * files nor an environment. `now` is the time of the wall clock.
 */
export function wasi(now: () => number) {
	const shim = new WASIShim({ sandbox: { args: [], enableNetwork: false, env: {}, preopens: {} } });

	return {
		...shim.getImportObject(),
		// The one of the library ends the process of the tests.
		"wasi:cli/exit": { exit, exitWithCode: exit },
		"wasi:clocks/wall-clock": {
			now: () => ({ seconds: BigInt(Math.floor(now() / 1000)), nanoseconds: Math.floor((now() % 1000) * 1_000_000) }),
		},
	};
}
