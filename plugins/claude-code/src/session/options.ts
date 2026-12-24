import type { ControlRequest } from "../requests.ts";
import type { Known } from "./known.ts";
import type {
	ConfigurationOption,
	ConfigurationOptionCategory,
	ConfigurationOptionChoice,
} from "@jade/plugin-sdk/contract";

import { effortChoice, modelChoice } from "../models.ts";
import { permissionModes } from "../modes.ts";
import { setEffort, setModel, setPermissionMode } from "../requests.ts";

/** The request that changes each option of a session. */
const changeRequests = { model: setModel, effort: setEffort, permissionMode: setPermissionMode };

/** An option that the person can change. It has the name of the member of `Known` with its value. */
export type OptionIdentifier = keyof typeof changeRequests;

export function isOption(identifier: string): identifier is OptionIdentifier {
	return Object.hasOwn(changeRequests, identifier);
}

export function changeRequest(option: OptionIdentifier, value: string): ControlRequest {
	return changeRequests[option](value);
}

/** The options of a session, or nothing until Claude Code answered `initialize`. */
export function optionsOf({ models, model, effort, permissionMode }: Known): ConfigurationOption[] | undefined {
	if (models === undefined) return undefined;

	const options: ConfigurationOption[] = [];

	if (model !== undefined) options.push(select("model", "Model", "model", model, models.map(modelChoice)));

	const levels = models.find(({ value }) => value === model)?.supportedEffortLevels ?? [];

	if (effort !== undefined && levels.length > 0) {
		// The option shows the effort that holds, also when the model does not list it.
		const offered = levels.includes(effort) ? levels : [...levels, effort];

		options.push(select("effort", "Effort", "thinkingLevel", effort, offered.map(effortChoice)));
	}

	if (permissionMode !== undefined)
		options.push(select("permissionMode", "Permission mode", "mode", permissionMode, permissionModes(permissionMode)));

	return options;
}

function select(
	identifier: OptionIdentifier,
	name: string,
	category: ConfigurationOptionCategory,
	currentValue: string,
	choices: ReadonlyArray<ConfigurationOptionChoice>,
): ConfigurationOption {
	return { identifier, name, category, control: { type: "select", currentValue, choices } };
}
