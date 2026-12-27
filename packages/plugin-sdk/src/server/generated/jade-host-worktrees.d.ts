/** @module Interface jade:host/worktrees@0.7.3 **/
/**
 * Answers `on-list`, with the JSON of `ProjectRepositories` of `jade-protocol`. It can
 * be 1 MiB long. The host sets `worktreesFolder` and the `sessions` itself.
 */
export function answerList(number: number, answer: string): void;
/**
 * Answers `on-check`, with the JSON of `WorktreeCheck` of `jade-protocol`. It can be 1
 * MiB long. An answer without a reason lets the host take the worktree away, so a
 * plugin that could not find something out gives that as a reason, or calls `fail`.
 */
export function answerCheck(number: number, answer: string): void;
/**
 * Says that the plugin has no answer to one of the two, with a problem for the
 * person.
 */
export function fail(number: number, problem: string): void;
