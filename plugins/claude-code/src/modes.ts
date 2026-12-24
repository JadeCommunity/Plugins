import type { ConfigurationOptionChoice } from "@jade/plugin-sdk/contract";

/**
 * The modes that Jade offers. Claude Code tells the one that holds and has no list of them, so they come from
 * `claude --help` of 2.1.339. It has more, and `permissionModes` adds the one that holds.
 */
const offeredModes: ReadonlyArray<ConfigurationOptionChoice> = [
	{ value: "default", name: "Default", description: "Asks before it edits a file or runs a command." },
	{
		value: "acceptEdits",
		name: "Accept edits",
		description: "Edits files without asking, and asks before it runs a command.",
	},
	{ value: "plan", name: "Plan", description: "Plans and changes nothing." },
];

/**
 * The mode in which Claude Code does everything without asking. A session gets into it only when it starts in it, so Jade
 * shows it only when the person made it the default of Claude Code (D-0145).
 */
const unrestrictedMode: ConfigurationOptionChoice = {
	value: "bypassPermissions",
	name: "Bypass permissions",
	description: "Edits files and runs commands without asking.",
	unrestricted: true,
};

/** The permission modes that the person can pick, and after them the current one when it is another. */
export function permissionModes(current: string | undefined): ReadonlyArray<ConfigurationOptionChoice> {
	if (current === undefined || offeredModes.some(({ value }) => value === current)) return offeredModes;

	if (current === unrestrictedMode.value) return [...offeredModes, unrestrictedMode];

	return [...offeredModes, { value: current, name: current }];
}
