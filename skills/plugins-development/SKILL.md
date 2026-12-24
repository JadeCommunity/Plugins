---
name: plugins-development
description: How the plugin SDK, the default plugins and the themes of Jade are built and where each side runs. Load before writing, changing or reviewing the SDK, a plugin or a theme.
---

# The SDK and the plugins

## Plugins

- The server side of a plugin is one JavaScript file that holds everything it uses. It runs in the host, on the QuickJS of `jade-runner`. There is no Node there: no `fs`, no `child_process` and no network, only what the SDK offers.
- The client side is TSX, built with `nsh`. It runs in an engine of its own in the application.
- The default plugins use only the public SDK. When one needs something more, the SDK gains it for everyone.
- A default plugin lives in `plugins/<identifier>/`, with its `plugin.toml` and its files.

## Themes

- A theme is a JSON file with its name, its kind (`dark` or `light`) and its colors. A theme plugin lists its files under `themes` in `plugin.toml` and has no code (D-0122).
- `schemas/theme.schema.json` is the contract of a theme: every token that the views of Jade name, all required, each an opaque color `#rrggbb`.
- Application takes the contract and the default themes from this repository at a fixed commit. Its views can use a new token only after it is here, in the schema and in every theme.

## Tests

- Tests live in `test/` of the repository, a package or a plugin, never in `src/`. `devenv tasks run plugins:test` runs all of them with `bun test`.
- A plugin with a server side plays recordings of its agent with `Recording` of `@jade/plugin-sdk/test`, in Bun and in the runner of Host. `plugins:test` first builds that runner with Rust, once for each revision of `host.json`.
- `devenv tasks run plugins:expect --input recording=plugins/pi/recordings/cancel.jsonl` writes what the plugin does into the `expect` of a recording. Read the difference before you commit it.
- The tests of the themes check every theme that a `plugin.toml` lists against the contract, that its text keeps a contrast of 4.5 to 1 on every surface (D-0092), and that `attention`, which is a mark and never text, keeps 3 to 1.

## The SDK

- `packages/plugin-sdk` is the package `@jade/plugin-sdk`. Its README says what each part holds and how it works. Keep it true.
- `plugins/pi` is the plugin of Pi and the example of the SDK. Its driver is one module for each part of a session, in `src/session/`.
- The types of the session model and of the interfaces of the host are generated from Host, at the revision in `packages/plugin-sdk/host.json`. Never edit a file in `generated/`. Change the revision or the generator, and run `devenv tasks run plugins:generate`.

## Checks

- `devenv tasks run plugins:format plugins:check plugins:lint plugins:test`, and CI runs the same. `plugins:check` also compares the generated types with Host.
- oxfmt and oxlint come from `package.json` and also run as Git hooks (D-0115). The rules of `@jade/lint` of Application hold here too (D-0119), although nothing runs them yet: guard clauses and no `else`, a blank line before `return` and control flow, whole words.

## TypeScript

- The code of a plugin reads as its own logic. It holds no name or tag of `wit/host.wit`: what is missing goes into the SDK.
- Use Effect 4 for services, errors, schemas and concurrency. Expected failures are typed errors, not exceptions.
- Decode what crosses a boundary with a Schema: a line of an agent, the output of a program, a message between the two sides.
- Bundle with `buildServer` of the SDK, which `devenv tasks run plugins:build` runs for every plugin.
