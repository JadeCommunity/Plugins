import type { ControlAnswer, Model } from "../messages.ts";

import { modelsIn, permissionModeIn } from "../answers.ts";
import { defaultModel } from "../models.ts";

/** What the driver knows about the model, the effort and the permission mode of a session. */
export type Known = {
	/** The models that Claude Code offers. There are none until it answers `initialize`. */
	readonly models?: ReadonlyArray<Model>;

	readonly model?: string | undefined;
	readonly effort?: string | undefined;
	readonly permissionMode?: string | undefined;
};

/** Takes the answer to `initialize`. A model that Claude Code does not list gives way to its default. */
export function withAnswer(known: Known, response: ControlAnswer["response"]): Known {
	const models = modelsIn(response);
	const find = (value: string | undefined) => models.find((model) => model.value === value);
	const model = find(known.model) ?? find(defaultModel) ?? models[0];

	return { ...known, models, model: model?.value, permissionMode: permissionModeIn(response) };
}

/** Takes the model that Claude Code names by its full name. More than one choice can stand for the same model. */
export function withModel(known: Known, resolvedModel: string | null | undefined): Known {
	if (resolvedModel == null) return known;

	const matches = (known.models ?? []).filter((model) => model.resolvedModel === resolvedModel);
	const [first] = matches;

	if (first === undefined || matches.some(({ value }) => value === known.model)) return known;

	return { ...known, model: first.value };
}

/** Takes the permission mode that Claude Code tells. */
export function withPermissionMode(known: Known, permissionMode: string | null | undefined): Known {
	if (known.models === undefined || permissionMode == null || known.permissionMode === permissionMode) return known;

	return { ...known, permissionMode };
}

/** Takes the effort that applies. */
export function withEffort(known: Known, effort: string | undefined): Known {
	return effort === undefined || effort === known.effort ? known : { ...known, effort };
}
