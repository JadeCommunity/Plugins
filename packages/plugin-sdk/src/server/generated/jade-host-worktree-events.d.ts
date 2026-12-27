/** @module Interface jade:host/worktree-events@0.7.3 **/
/**
 * Asks in which repositories a session of the project can work: the one that has the
 * folder, or else those right inside of it, and which worktrees each one has. The host
 * asks when a person is about to start a session.
 */
export function onList(request: ListRequest): void;
/**
 * Asks what would be lost if the worktree went: files that are not committed, ignored
 * files that nothing makes again, commits that neither the main branch nor a merged
 * pull request has, and repositories and worktrees inside of it. The host asks before
 * it takes a worktree away.
 */
export function onCheck(request: CheckRequest): void;
/**
 * A question about the repositories of a project.
 */
export interface ListRequest {
  /**
   * The number that the answer names.
   */
  number: number,
  /**
   * The absolute path of the folder of the project.
   */
  folder: string,
}
/**
 * A question about what would be lost with a worktree.
 */
export interface CheckRequest {
  /**
   * The number that the answer names.
   */
  number: number,
  /**
   * The first folder of the repository.
   */
  repository: string,
  /**
   * The absolute path of the worktree.
   */
  folder: string,
}
