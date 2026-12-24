import type { ToolArguments } from "../messages.ts";

import { Predicate } from "effect";

/** The member `name` of the arguments of a tool call, when it is a text. */
export function textIn(parameters: ToolArguments, name: string): string | undefined {
	const value = memberOf(parameters, name);

	return Predicate.isString(value) ? value : undefined;
}

/** The member `name` of the arguments of a tool call. */
export function memberOf(parameters: ToolArguments, name: string): ToolArguments | undefined {
	return Predicate.hasProperty(parameters, name) ? parameters[name] : undefined;
}
