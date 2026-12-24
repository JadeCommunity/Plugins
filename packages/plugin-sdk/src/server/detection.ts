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

/** What a plugin found out about an agent. */
export type Detection = {
	/** The version of the agent. Left out when the plugin could not read it. */
	readonly version?: string | undefined;

	readonly signIn: SignIn;

	readonly support: Support;
};
