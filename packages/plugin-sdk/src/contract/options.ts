import type {
	ConfigurationOption,
	ConfigurationOptionCategory,
	ConfigurationOptionChoice,
	ImageSupport,
} from "./generated/session-model.ts";

import { String } from "effect";

/** The types of image that the models of the large providers take. */
export const commonImages: ImageSupport = { mediaTypes: ["image/png", "image/jpeg", "image/gif", "image/webp"] };

/** A choice that has no name but its value, such as an effort. */
export function choiceOf(value: string): ConfigurationOptionChoice {
	return { value, name: String.capitalize(value) };
}

/** An option of a session with a list of choices. */
export function selectOption(
	identifier: string,
	name: string,
	category: ConfigurationOptionCategory,
	currentValue: string,
	choices: ReadonlyArray<ConfigurationOptionChoice>,
): ConfigurationOption {
	return { identifier, name, category, control: { type: "select", currentValue, choices } };
}
