# Plugins

The SDK for Jade plugins and the default plugins, written in TypeScript with Effect 4 (D-0112). It is one of the repositories of the Jade workspace. The workspace rules are in `../AGENTS.md`.

## Language

- Write code, identifiers, comments, commit messages, file names and documentation in English.

## Markdown

- Load the humanizer skill (`.agents/skills/humanizer`, from https://github.com/blader/humanizer) before writing or editing Markdown: documentation, decisions, pull request descriptions and comments in files.

## Naming

- Never abbreviate words in names of things the project defines: variables, functions, types, modules, files and directories.
- Use full words: `configuration` not `conf`, `application` not `app`, `response` not `res`, `request` not `req`, `error` not `err`, `context` not `ctx`, `repository` not `repo`, `database` not `db`, `identifier` not `id`, `message` not `msg`, `temporary` not `tmp`, `index` not `idx`, `count` not `cnt`, `buffer` not `buf`, `information` not `info`, `utilities` not `utils`.
- Names required by a language, tool or protocol keep their spelling, such as `impl`, `fmt`, `HTTP` and `URL`.

## Code

- Write idiomatic code for the language in use: its naming conventions, layout, error handling and standard tooling.
- Prefer composition over inheritance. Build behaviour from small units and shared interfaces.
- Borrow instead of copying. Avoid unnecessary allocations. Reserve capacity when the size is known.
- Ask before adding complex or unusual code for small performance gains.
- Do not silence warnings. Fix them. If a suppression is unavoidable, keep its scope narrow and explain it in a comment.
- Add comments only where they explain a non-obvious decision, invariant or workaround. Do not restate the code.
- Separate logical groups within a function with blank lines.

## Plugins

- The server side of a plugin is one JavaScript file that holds everything it uses. It runs in the host, on the QuickJS of `jade-runner`. There is no Node there: no `fs`, no `child_process` and no network, only what the SDK offers.
- The client side is TSX, built with `nsh`. It runs in an engine of its own in the application.
- The default plugins use only the public SDK. When one needs something more, the SDK gains it for everyone.

## TypeScript

- Use Effect 4 for services, errors, schemas and concurrency. Expected failures are typed errors, not exceptions.
- Decode what crosses a boundary with a Schema: a line of an agent, the output of a program, a message between the two sides.
- Bundle with Bun.

## Tooling

- Run project tools through devenv: `devenv shell -- <command>`, or `devenv tasks run <task>` for reusable commands.
- Reusable commands are devenv tasks (decision D-0008 in the Jade planning database). Do not add another task runner or package manager.
- Generated files (`.editorconfig`, `.rustfmt.toml`, `.pi/mcp.json`, `.pi/extensions/`, `.agents/skills/`) come from the profile that `devenv.yaml` imports from the Nix repository (`github:JadeCommunity/Nix`). Change the profile there, not the generated files. They are ignored by git.
- Skills are installed by devenv tasks with `bunx skills add`, outside CI only (T-0090). Their versions are pinned in `skills-lock.json`, which is committed.

## Worktrees

- Each task runs in its own agent session and its own worktree.
- Create worktrees with the `worktree_create` tool or `/worktree create <name>`, never with `git worktree add`. It runs `git twig new -b <name> <path> HEAD` and prepares the worktree's devenv shell.
- Remove worktrees with the `worktree_remove` tool or `/worktree remove <path>`, never by hand. It removes a worktree only when nothing would be lost.
- git twig copies only committed files. Commit `devenv.nix` and `devenv.lock` before creating worktrees that depend on them.

## Validation

- Before finishing a change, run the formatter, the linter and the tests through devenv. Checks must pass without warnings.
- Do not commit or push unless the person asks. A subagent that carries out a task commits in its worktree, pushes its branch and opens a pull request without asking, and never merges it (D-0072).

## Commits

- Write commit messages as Conventional Commits: `<type>(<scope>): <summary>`, with a type such as `feat`, `fix`, `docs` or `chore`. Start the summary with a capital letter.
- When a commit carries out a record of the planning database (`Database/` in the Jade workspace), put the record's identifier in the scope: `feat(T-0012): Sign in with a passkey`, `chore(D-0005): Install the humanizer skill`. Use the task when there is one, and otherwise the decision, refinement or epic that the change carries out. Leave the scope out when no record applies.
