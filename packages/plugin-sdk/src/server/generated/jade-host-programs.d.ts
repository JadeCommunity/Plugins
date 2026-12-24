/** @module Interface jade:host/programs@0.6.0 **/
/**
 * Finds a program by name on the host's PATH.
 * 
 * Returns the absolute path of the program, or nothing when the program
 * is not on the PATH or the plugin's manifest does not name it.
 */
export function find(name: string): string | undefined;
/**
 * Runs a program with arguments and waits for it to end.
 * 
 * The program runs without a shell, with the filtered environment of
 * D-0034. The program of the plugin's agent is the one that the person
 * set for the agent, and it also gets the variables of the agent
 * (D-0085). A program that ends with a non-zero exit code is not a
 * failure: its exit code is in the output.
 *
 * @throws {Failure} To return the error of the result, throw it, or an `Error` that has it as its `payload`.
 */
export function run(name: string, arguments: Array<string>, limits: Limits): Output;
/**
 * What a program printed and how it ended.
 */
export interface Output {
  /**
   * The exit code of the program.
   */
  exitCode: number,
  /**
   * Everything the program wrote to its standard output.
   */
  standardOutput: string,
  /**
   * Everything the program wrote to its standard error.
   */
  standardError: string,
}
/**
 * The limits of one run.
 */
export interface Limits {
  /**
   * How long the program may run, in milliseconds, before the host stops it.
   */
  timeoutMilliseconds: number,
  /**
   * How many bytes the program may write to each of its standard output
   * and its standard error, before the host stops it.
   */
  outputBytes: number,
}
/**
 * Why a program did not run to completion.
 * # Variants
 * 
 * ## `"not-declared"`
 * 
 * The plugin's manifest does not name the program.
 * ## `"not-found"`
 * 
 * The program is not on the host's PATH.
 * ## `"timed-out"`
 * 
 * The program ran longer than the timeout and the host stopped it.
 * ## `"output-too-large"`
 * 
 * The program wrote more than the output limit and the host stopped it.
 */
export type Failure = "not-declared" | "not-found" | "timed-out" | "output-too-large";
