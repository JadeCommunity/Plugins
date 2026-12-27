/** @module Interface jade:host/background-programs@0.7.2 **/
/**
 * Starts a program with arguments in `folder`, and returns its number, which
 * no other program of the plugin has while the host runs.
 * 
 * The program runs without a shell. 4 programs of a plugin run at once,
 * and 8 of all plugins. The next ones wait for their turn, in order.
 * 
 * `folder` is an absolute path. It must be the folder of a project or of a
 * session, a worktree of a repository in one of them or around it, or a
 * folder inside of these. The host follows links and `..` first. It looks
 * when the turn of the program comes, so a refused folder is an event.
 * 
 * The program gets `PATH`, `HOME` and `XDG_CONFIG_HOME` of the host, and
 * variables with which git asks nobody, takes no optional lock and runs
 * neither a credential helper nor `core.fsmonitor`. The host also adds
 * `--no-ext-diff` and `--no-textconv` to the commands of git that show
 * changes. The program of the plugin's agent gets the variables of the
 * agent too (D-0085).
 * 
 * This is no sandbox: the program runs as the host's user (D-0034).
 *
 * @throws {Refusal} To return the error of the result, throw it, or an `Error` that has it as its `payload`.
 */
export function start(name: string, arguments: Array<string>, folder: string, limits: Limits): number;
/**
 * Reads a part of the standard output of a program that ended, from the byte
 * at `offset`. It returns `length` bytes, or 1 MiB when that is less, and
 * fewer at the end. Past the end it returns none.
 * 
 * Returns nothing when the host keeps no output of the program: it did not
 * end, wrote nothing, did not run to its end, or was released.
 */
export function read(program: number, offset: number, length: number): Uint8Array | undefined;
/**
 * Forgets a program and its output. One that runs or waits ends without an
 * event. The host keeps an output until then, and 64 MiB of a plugin
 * together. It does nothing for a program that the host does not know.
 */
export function release(program: number): void;
/**
 * The limits of one program. The host takes its own where it is lower.
 */
export interface Limits {
  /**
   * How long the program may run, in milliseconds, before the host ends
   * it. The host allows 5 minutes. The time that it waits for its turn
   * does not count.
   */
  timeoutMilliseconds: number,
  /**
   * How many bytes the program may write to each of its standard output
   * and its standard error, before the host ends it. The host allows 16
   * MiB.
   */
  outputBytes: number,
}
/**
 * Why the host does not take a program.
 * # Variants
 * 
 * ## `"not-declared"`
 * 
 * The plugin's manifest does not name the program or this interface, or
 * the call that runs reaches no program.
 * ## `"not-found"`
 * 
 * The program is not on the host's PATH.
 * ## `"argument-refused"`
 * 
 * The host does not pass one of the arguments on. For `git` these are
 * the options before its command, which can move it to another folder
 * or give it a program to run, and `--ext-diff` and `--textconv`.
 * ## `"too-many-programs"`
 * 
 * The host keeps 64 programs for the plugin: those that run or wait, and
 * those that ended with an output that the plugin did not release.
 */
export type Refusal = "not-declared" | "not-found" | "argument-refused" | "too-many-programs";
