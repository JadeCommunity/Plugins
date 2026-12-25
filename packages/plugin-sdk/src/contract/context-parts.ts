import type { ContextPart } from "./generated/session-model.ts";

/**
 * Shares `total` tokens out among `parts`, to each one by the tokens that it has now. The result adds up to `total` in
 * whole tokens, and a part that gets none is left out.
 *
 * The parts of a session have to add up to the tokens in use. A driver fits them when the numbers of its agent do not, or
 * when it only knows how large each part is next to the others.
 */
export function fitParts(parts: ReadonlyArray<ContextPart>, total: number): ContextPart[] {
	const sum = parts.reduce((tokens, part) => tokens + part.tokens, 0);

	if (sum === 0) return [];

	// Each part ends where its share of the running sum ends, so what rounding takes from one goes to the next.
	let passed = 0;
	let given = 0;

	return parts.flatMap((part) => {
		passed += part.tokens;

		const tokens = Math.round((passed / sum) * total) - given;

		given += tokens;

		return tokens > 0 ? [{ ...part, tokens }] : [];
	});
}
