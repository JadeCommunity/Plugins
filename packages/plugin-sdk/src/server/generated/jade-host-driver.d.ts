/** @module Interface jade:host/driver@0.7.0 **/
/**
 * Starts or resumes a session. The host calls it before it starts the
 * agent's process, and starts the process with what it returns.
 */
export function start(session: SessionStart): Launch;
/**
 * Translates a line that the agent wrote to its standard output, without
 * the line feed.
 */
export function onOutput(session: string, line: string): Array<Action>;
/**
 * Translates a command of a person.
 */
export function onCommand(session: string, command: Command): Array<Action>;
/**
 * Tells the driver that the agent's process ended, with its exit code, or
 * with nothing when a signal ended it. The session gets no other call
 * until it starts again, so the driver can drop what it keeps for it.
 */
export function onExit(session: string, code: number | undefined): Array<Action>;
/**
 * Says how to run `agent` once so that it lists its models and its
 * permission modes. `settings` holds every setting that the manifest
 * declares.
 * 
 * The host starts the program of the manifest as it does for a session,
 * with the variables and the settings of the person, in an empty folder.
 * It writes the input of the listing, and calls `on-listing-output` with
 * each line that the agent writes, until the driver returns the offer, the
 * agent exits or a time limit passes. The agent's standard input stays open
 * until then.
 */
export function listModels(agent: string, settings: Array<Setting>): Listing;
/**
 * Translates a line that `agent` wrote during a listing, without the
 * line feed. Returns more to write to the agent, or what the agent offers
 * once the driver has read all of it, and nothing for any other line.
 */
export function onListingOutput(agent: string, line: string): ListingAnswer | undefined;
export type Setting = import('./jade-host-settings.js').Setting;
/**
 * A model that the person picked for a new session (T-0078).
 */
export interface ModelChoice {
  /**
   * The value of one of the models that the driver listed.
   */
  model: string,
  /**
   * The value of one of the efforts of that model, or nothing for the
   * agent's default.
   */
  effort?: string,
}
/**
 * A session that starts or resumes.
 */
export interface SessionStart {
  /**
   * Jade's identifier of the session. It stays the same when the
   * session resumes.
   */
  session: string,
  /**
   * The identifier of the agent in the plugin's manifest.
   */
  agent: string,
  /**
   * The absolute path of the project folder, where the agent's process
   * runs.
   */
  folder: string,
  /**
   * The agent's own identifier of the session, for a session that
   * resumes. Nothing for a new session.
   */
  agentSession?: string,
  /**
   * The plan that the session showed last, as the JSON of `Plan`, with
   * no entries for a new session (D-0098). A driver rebuilds what it
   * knows of the plan from it, so that the agent's changes of earlier
   * steps apply after a restart. An entry that a host stored before
   * this version has no identifier.
   */
  plan: string,
  /**
   * The model that the person picked, from the models that the driver
   * listed. The host gives it until the driver has emitted the
   * configuration options of the session, and gives nothing after that,
   * or when the person picked none. The agent then starts on its own
   * default.
   */
  model?: ModelChoice,
  /**
   * The permission mode that the person picked, the value of one of the
   * modes that the driver listed (T-0152). The host gives it as it gives
   * `model`. The agent must be in the mode before its first turn.
   */
  mode?: string,
  /**
   * Every setting that the manifest declares, with its value.
   */
  settings: Array<Setting>,
}
/**
 * An environment variable.
 */
export interface Variable {
  /**
   * The name of the variable.
   */
  name: string,
  /**
   * The value of the variable.
   */
  value: string,
}
/**
 * What the host needs to run an agent once, so that it lists the models
 * and the permission modes that it offers before any session exists
 * (T-0078, T-0152).
 */
export interface Listing {
  /**
   * Arguments for this run. They take the place of the arguments of a
   * session in `launch`.
   */
  arguments: Array<string>,
  /**
   * Variables for this run. They take the place of the variables of a
   * session in `launch`.
   */
  environment: Array<Variable>,
  /**
   * The bytes that the host writes to the agent's standard input when it
   * starts.
   */
  input: Uint8Array,
}
/**
 * What the driver wants after a line of a listing.
 */
export type ListingAnswer = ListingAnswerWrite | ListingAnswerOffer;
/**
 * Writes the bytes to the agent's standard input, as they are, so that
 * the agent says more (T-0177).
 */
export interface ListingAnswerWrite {
  tag: 'write',
  val: Uint8Array,
}
/**
 * What the agent offers, as the JSON of `AgentOffer`. It ends the
 * listing.
 */
export interface ListingAnswerOffer {
  tag: 'offer',
  val: string,
}
/**
 * The person's answer to a permission request.
 */
export interface PermissionAnswer {
  /**
   * The identifier of the permission request.
   */
  request: string,
  /**
   * The identifier of the option that the person chose.
   */
  option: string,
}
/**
 * The person's answer to a question.
 */
export interface QuestionAnswer {
  /**
   * The identifier of the question.
   */
  question: string,
  /**
   * The answer, as the JSON of `QuestionAnswer`.
   */
  answer: string,
}
/**
 * A new value for a configuration option of the session.
 */
export interface ConfigurationChange {
  /**
   * The identifier of the configuration option.
   */
  option: string,
  /**
   * The value, as the JSON of `ConfigurationOptionValue`.
   */
  value: string,
}
/**
 * What a person asks of a session, through a client.
 */
export type Command = CommandPrompt | CommandCancel | CommandAnswerPermission | CommandAnswerQuestion | CommandChangeConfiguration;
/**
 * A prompt, as the JSON of a list of `PromptContent`. The host sends
 * one only when no turn runs. It has an image only when the driver said
 * that the model of the session takes its media type, in the options of
 * the session or in `AgentOffer`. The host checked its bytes.
 */
export interface CommandPrompt {
  tag: 'prompt',
  val: string,
}
/**
 * Cancels the running turn.
 */
export interface CommandCancel {
  tag: 'cancel',
}
/**
 * Answers a permission request that the driver asked.
 */
export interface CommandAnswerPermission {
  tag: 'answer-permission',
  val: PermissionAnswer,
}
/**
 * Answers a question that the driver asked.
 */
export interface CommandAnswerQuestion {
  tag: 'answer-question',
  val: QuestionAnswer,
}
/**
 * Changes a configuration option.
 */
export interface CommandChangeConfiguration {
  tag: 'change-configuration',
  val: ConfigurationChange,
}
/**
 * What the driver asks the host to do.
 */
export type Action = ActionEmit | ActionWrite | ActionAskPermission | ActionAskQuestion | ActionEndTurn | ActionSignInRequired | ActionStop;
/**
 * Publishes an update of the session, as the JSON of `Update`. The
 * update is of a `session/` kind and names the session of the call.
 * The kinds `session/turn`, `session/permissionRequest`,
 * `session/question`, `session/queuedPrompt`, `session/queue` and
 * `session/snapshot` are the host's: the other actions and the host
 * make them. So is a block of the type `image`, because the host
 * keeps the bytes, and the senders of a message. So are the state of the session, whether it
 * settles after its turn, whether it waits for the person, whether
 * its queue is paused and its error, which a `session/details`
 * update leaves out. The host shortens the title of a tool call to 4
 * KiB and its command to 128 KiB.
 */
export interface ActionEmit {
  tag: 'emit',
  val: string,
}
/**
 * Writes the bytes to the standard input of the agent's process, as
 * they are. The driver adds the line feed that its protocol needs.
 */
export interface ActionWrite {
  tag: 'write',
  val: Uint8Array,
}
/**
 * Asks the person for permission, with the JSON of a pending
 * `PermissionRequest`. Only a person answers it (D-0034). The answer
 * comes back as a command.
 * 
 * The host shortens the title and the detail to 129 KiB each, the
 * contents to 128 KiB together and the name of an option to 4 KiB, and
 * tells the person how much is missing. The driver does not hear of it:
 * each option keeps its identifier, and the answer names that. The host
 * refuses the action when it has more than 100 options or 1000 contents,
 * or a change whose path is longer than 4 KiB.
 */
export interface ActionAskPermission {
  tag: 'ask-permission',
  val: string,
}
/**
 * Asks the person a question, with the JSON of a pending `Question`.
 * The answer comes back as a command.
 * 
 * The host shortens the title and the detail to 129 KiB each, and the
 * label and the description of an option and the placeholder of a field
 * to 4 KiB each, as for a permission. It refuses the action when the
 * question has more than 1000 options, or an initial text of more than 1
 * MiB, because the person would send that back without its end.
 */
export interface ActionAskQuestion {
  tag: 'ask-question',
  val: string,
}
/**
 * Ends the turn, with the JSON of its `StopReason`, or with nothing
 * when the agent did not say why.
 */
export interface ActionEndTurn {
  tag: 'end-turn',
  val: string | undefined,
}
/**
 * Tells the host that the agent needs the person to sign in to it, with
 * a hint for the person, such as the command that signs in. The agent
 * shows as needing a sign-in until the person refreshes the agents
 * (D-0080). The host ends the turn as refused, stops the agent's
 * process, and shows the hint as the error of the session, so the
 * driver returns no `end-turn` and no `stop` for it.
 */
export interface ActionSignInRequired {
  tag: 'sign-in-required',
  val: string,
}
/**
 * Stops the agent's process. The host then calls `on-exit`.
 */
export interface ActionStop {
  tag: 'stop',
}
/**
 * What the host needs to start the agent's process for a session, and
 * what it does once the process runs.
 */
export interface Launch {
  /**
   * Arguments for this session. They follow the program and the
   * arguments of the manifest, and the arguments that the person sets
   * follow them (D-0085).
   */
  arguments: Array<string>,
  /**
   * Variables for this session. They win over the variables of the
   * manifest, and the variables that the person sets win over them.
   */
  environment: Array<Variable>,
  /**
   * The actions that the host carries out once the process runs.
   */
  actions: Array<Action>,
}
