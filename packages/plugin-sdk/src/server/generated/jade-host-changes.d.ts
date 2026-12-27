/** @module Interface jade:host/changes@0.7.2 **/
/**
 * Answers `on-look`, with the JSON of `ChangesAnswer` of `jade-protocol`. It can be
 * 4 MiB long. The host keeps the first 100 repositories, and the first 1000 files
 * of each list. The numbers in the answer stay, so they count every file.
 */
export function answerLook(look: number, answer: string): void;
/**
 * Answers `on-file`.
 */
export function answerFile(request: number, content: FileContent): void;
/**
 * Says that the plugin has no answer to one of the two, with a problem for the
 * person.
 */
export function fail(number: number, problem: string): void;
/**
 * The change of a file.
 */
export type FileContent = FileContentPatch | FileContentBinary | FileContentTooLarge | FileContentGone;
/**
 * The standard output of this program of `background-programs` is the patch, in
 * the unified format of git. The host takes the output, so the plugin does not
 * read or release it. One of more than 4 MiB counts as too large.
 */
export interface FileContentPatch {
  tag: 'patch',
  val: number,
}
/**
 * The content of the file is no text.
 */
export interface FileContentBinary {
  tag: 'binary',
}
/**
 * The change is too long to show.
 */
export interface FileContentTooLarge {
  tag: 'too-large',
}
/**
 * The file does not differ any more, or is gone.
 */
export interface FileContentGone {
  tag: 'gone',
}
