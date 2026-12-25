# Plugins

The SDK for Jade plugins and the default plugins, written in TypeScript with Effect 4 (D-0112). It is one of the repositories of the Jade workspace.

- Write code, comments, commit messages, file names and documentation in English.
- Never abbreviate a word in a name the project defines: `configuration`, not `conf`.
- Create and remove worktrees only with the `worktree_create` and `worktree_remove` tools.
- Do not commit or push unless the person asks. A subagent that carries out a task commits, pushes its branch and opens a pull request, and never merges (D-0072).
- Record the work in the planning database: a task for each piece of work, a decision for each choice of the owner.
- Before finishing a change, run the formatter, the linter and the tests through devenv. Checks pass without warnings.

## Learning more about Effect

This repository uses the Effect Typescript library.

Before writing any Effect code, first read `node_modules/effect/AGENTS.md`
**completely**, and follow the links in the file when required.

If you need to learn more about particular Effect apis and concepts that the
guide doesn't cover, search through the source code in `node_modules/effect/src`.

The skill `plugins-development` says where this repository differs from that guide, and why.

## Skills

Load a skill before the work it covers:

| Skill                 | Work                                                  |
| --------------------- | ----------------------------------------------------- |
| `plugins-development` | writing or changing the SDK or a plugin               |
| `jade-code`           | writing or reviewing code                             |
| `jade-tooling`        | devenv files, tasks, tools and skills                 |
| `jade-workflow`       | a worktree, a commit, a push or a pull request        |
| `jade-planning`       | a record of the planning database                     |
| `humanizer`           | Markdown, a commit body or the text of a pull request |
