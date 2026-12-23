---
name: plugins-development
description: How the plugin SDK and the default plugins of Jade are built and where each side runs. Load before writing, changing or reviewing the SDK or a plugin.
---

# The SDK and the plugins

## Plugins

- The server side of a plugin is one JavaScript file that holds everything it uses. It runs in the host, on the QuickJS of `jade-runner`. There is no Node there: no `fs`, no `child_process` and no network, only what the SDK offers.
- The client side is TSX, built with `nsh`. It runs in an engine of its own in the application.
- The default plugins use only the public SDK. When one needs something more, the SDK gains it for everyone.

## TypeScript

- Use Effect 4 for services, errors, schemas and concurrency. Expected failures are typed errors, not exceptions.
- Decode what crosses a boundary with a Schema: a line of an agent, the output of a program, a message between the two sides.
- Bundle with Bun.
