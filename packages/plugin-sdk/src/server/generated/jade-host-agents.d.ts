/** @module Interface jade:host/agents@0.7.0 **/
/**
 * Detects an agent.
 * 
 * `agent` is the identifier of the agent in the plugin's manifest, and
 * `settings` holds every setting that the manifest declares. The plugin
 * reads what it needs through the `programs` interface.
 */
export function detect(agent: string, settings: Array<Setting>): Status;
export type Setting = import('./jade-host-settings.js').Setting;
/**
 * Whether the plugin supports the installed version of an agent (D-0080).
 */
export type Support = SupportSupported | SupportUnsupported;
/**
 * The plugin supports the version, or could not read it.
 */
export interface SupportSupported {
  tag: 'supported',
}
/**
 * The plugin does not support the version, so the agent starts no
 * session. The text is a hint for the person, such as the oldest
 * version that the plugin supports.
 */
export interface SupportUnsupported {
  tag: 'unsupported',
  val: string,
}
/**
 * Whether the agent is signed in, as far as the plugin can tell (D-0080).
 */
export type SignIn = SignInUnknown | SignInSignedIn | SignInRequired;
/**
 * The plugin cannot tell. The host takes the agent as ready, and learns
 * otherwise from a session that the agent answers with an
 * authentication error (see `driver.action.sign-in-required`).
 */
export interface SignInUnknown {
  tag: 'unknown',
}
/**
 * The agent is signed in.
 */
export interface SignInSignedIn {
  tag: 'signed-in',
}
/**
 * The agent needs the person to sign in to it, on the host, with the
 * agent itself. The text is a hint for the person, such as the command
 * that signs in.
 */
export interface SignInRequired {
  tag: 'required',
  val: string,
}
/**
 * What the plugin found out about an agent.
 */
export interface Status {
  /**
   * The version of the agent, or nothing when the plugin could not read it.
   */
  version?: string,
  /**
   * Whether the agent is signed in.
   */
  signIn: SignIn,
  /**
   * Whether the plugin supports the version of the agent.
   */
  support: Support,
}
