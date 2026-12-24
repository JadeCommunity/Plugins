import type { ToolInput } from "../messages.ts";

import { Predicate } from "effect";

/** The member `name` of the input of a tool, or of a part of it, when it is a text. */
export function textIn(input: ToolInput, name: string): string | undefined {
	const value = memberOf(input, name);

	return Predicate.isString(value) ? value : undefined;
}

/** The items of the member `name` of the input of a tool. There are none when it is not a list. */
export function itemsIn(input: ToolInput, name: string): ReadonlyArray<ToolInput> {
	const value = memberOf(input, name);

	return Array.isArray(value) ? value : [];
}

/** The member `name` of the input of a tool, or of a part of it. */
export function memberOf(input: ToolInput, name: string): ToolInput | undefined {
	return Predicate.hasProperty(input, name) ? input[name] : undefined;
}
