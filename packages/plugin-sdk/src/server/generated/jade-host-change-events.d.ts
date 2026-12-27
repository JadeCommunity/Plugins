/** @module Interface jade:host/change-events@0.7.3 **/
/**
 * Asks what changed where a session works. The host asks when a turn of the
 * session ended, when a client opens the view, and when the person asks. While a
 * client has the view open, it also asks a moment after the agent edited files.
 * It asks once for each comparison that a client shows, and has at most one open
 * question for each.
 * 
 * The question has everything that the plugin needs, because the instance can be
 * a new one.
 */
export function onLook(look: Look): void;
/**
 * Asks for the change of one file.
 */
export function onFile(request: FileRequest): void;
/**
 * A question about what changed.
 */
export interface Look {
  /**
   * The number that the answer names.
   */
  number: number,
  /**
   * Jade's identifier of the session.
   */
  session: string,
  /**
   * The absolute path of the folder where the agent of the session runs. Empty
   * when the session is gone: the plugin forgets it, and what it answers has no
   * meaning.
   */
  folder: string,
  /**
   * What to compare with, a value of `Comparison` of `jade-protocol`.
   */
  comparison: string,
  /**
   * The absolute paths of the files that the agent said it edited, since the
   * session began, without the ones that it named a second time. The last edited
   * one comes first, and there are up to 5000.
   */
  edited: Array<string>,
  /**
   * Whether a client shows the files. Otherwise only the marks are of use.
   */
  files: boolean,
}
/**
 * A question about the change of one file.
 */
export interface FileRequest {
  /**
   * The number that the answer names.
   */
  number: number,
  session: string,
  comparison: string,
  /**
   * The `folder` of the repository, as the plugin gave it.
   */
  repository: string,
  /**
   * The `path` and the `oldPath` of the file, as the plugin gave them.
   */
  path: string,
  oldPath?: string,
}
