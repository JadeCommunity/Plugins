/** @module Interface jade:host/program-events@0.7.2 **/
/**
 * Tells the plugin that a program is over, once for each, in the instance
 * that started it. It comes after the call that started the program, so that
 * call cannot wait for it.
 */
export function onEnded(ended: EndedProgram): void;
/**
 * How a program ended.
 */
export type Outcome = OutcomeExited | OutcomeSignaled | OutcomeNotStarted | OutcomeFolderRefused | OutcomeTimedOut | OutcomeOutputTooLarge;
/**
 * It ran to its end, with this exit code. Another code than 0 is no
 * failure of the host.
 */
export interface OutcomeExited {
  tag: 'exited',
  val: number,
}
/**
 * A signal that did not come from the host ended it.
 */
export interface OutcomeSignaled {
  tag: 'signaled',
}
/**
 * The system could not start it.
 */
export interface OutcomeNotStarted {
  tag: 'not-started',
}
/**
 * The plugin may not use the folder, or there is no such folder. The
 * host does not say which.
 */
export interface OutcomeFolderRefused {
  tag: 'folder-refused',
}
/**
 * It ran longer than its limit, and the host ended it. A process that it
 * left behind and that holds its output counts too.
 */
export interface OutcomeTimedOut {
  tag: 'timed-out',
}
/**
 * It wrote more than its limit, or the outputs that the host keeps for
 * the plugin have no room for this one.
 */
export interface OutcomeOutputTooLarge {
  tag: 'output-too-large',
}
/**
 * A program that is over.
 */
export interface EndedProgram {
  /**
   * The number that `start` returned.
   */
  program: number,
  /**
   * How it ended.
   */
  outcome: Outcome,
  /**
   * How many bytes `read` has of its standard output. With 0 the host
   * forgot the program already.
   */
  outputBytes: number,
  /**
   * What it wrote to its standard error, up to 16 KiB. Empty when it did
   * not run to its end.
   */
  standardError: string,
}
