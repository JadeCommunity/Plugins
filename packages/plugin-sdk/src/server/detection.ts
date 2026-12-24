import { Data } from "effect";

/** Whether the agent is signed in, as far as the plugin can tell (D-0080). */
export type SignIn = Data.TaggedEnum<{
	/** The plugin cannot tell. The host learns it from a session, through `Session.requireSignIn`. */
	Unknown: {};

	SignedIn: {};

	/** The person has to sign in on the host. The hint says how, such as the command to run. */
	Required: { readonly hint: string };
}>;

export const SignIn = Data.taggedEnum<SignIn>();

/** Whether the plugin supports the installed version of the agent (D-0080). */
export type Support = Data.TaggedEnum<{
	/** The plugin supports the version, or could not read it. */
	Supported: {};

	/** The agent starts no session. The hint tells the person what to do, such as the oldest version that works. */
	Unsupported: { readonly hint: string };
}>;

export const Support = Data.taggedEnum<Support>();

/** The oldest version of an agent that a plugin supports. */
export type OldestVersion = {
	/** The name of the agent, for the person. */
	readonly agent: string;

	/** The version, as three numbers with dots. */
	readonly version: string;

	/** What updates the agent, as a sentence for the person. */
	readonly update: string;
};

const semanticVersion = /^v*(\d+)\.(\d+)\.(\d+)(?:[-+][\dA-Za-z.+-]+)?$/;

/**
 * Whether a plugin supports the version `found` of an agent.
 *
 * A pre-release counts as its version, so one of the oldest version is supported. So is a version that cannot be read,
 * because that says nothing against a session.
 */
export function supportSince(oldest: OldestVersion, found: string | undefined): Support {
	const numbers = numbersOf(found);
	const difference = numbersOf(oldest.version)
		.map((number, index) => (numbers[index] ?? number) - number)
		.find((part) => part !== 0);

	if (difference === undefined || difference > 0) return Support.Supported();

	return Support.Unsupported({
		hint: `${oldest.agent} ${found} is older than ${oldest.version}, the oldest version that this plugin supports. ${oldest.update}`,
	});
}

function numbersOf(version = ""): number[] {
	return semanticVersion.exec(version)?.slice(1).map(Number) ?? [];
}

/** What a plugin found out about an agent. */
export type Detection = {
	/** The version of the agent. Left out when the plugin could not read it. */
	readonly version?: string | undefined;

	readonly signIn: SignIn;

	readonly support: Support;
};
