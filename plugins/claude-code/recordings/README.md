# Recordings of Claude Code

Sessions of Claude Code in stream-json, copied from `crates/jade-plugin-claude-code/recordings` of Host at 1ba7fde. The
steps are those of `Recording` in `@jade/plugin-sdk/test`. What each step expects comes from the Rust plugin.

| File                            | What it holds                                                                              |
| ------------------------------- | ------------------------------------------------------------------------------------------ |
| `reply-with-tool.jsonl`         | Text, a `Bash` call that needs no permission and its result, usage, and the end of a turn. |
| `permission-allowed.jsonl`      | A command that needs permission, and the person allows it.                                 |
| `permission-refused.jsonl`      | The same command, and the person refuses it.                                               |
| `question.jsonl`                | `AskUserQuestion` with two options, and the person picks one.                              |
| `edits-and-plan.jsonl`          | `TaskCreate` and `TaskUpdate`, a `Write` and an `Edit`: a plan and two diffs.             |
| `cancelled.jsonl`               | A turn that the person cancels while the text streams.                                     |
| `cancelled-while-asking.jsonl`  | A cancel while a command waits for permission, and the next prompt.                        |
| `cancelled-while-running.jsonl` | A cancel while an allowed command runs, and the next prompt.                               |
| `not-signed-in.jsonl`           | A configuration folder that is empty. Claude Code answers `Not logged in`.                 |
| `settings-and-title.jsonl`      | A change of the permission mode, a change of the model, and a session renamed.             |
| `resumed.jsonl`                 | A session that resumes.                                                                    |
| `two-step-plan.jsonl`           | A plan of two tasks. Claude Code first loads its task tools with `ToolSearch`.             |
| `resumed-plan.jsonl`            | A session that resumes with a plan of two tasks, and completes the second one.             |
| `effort.jsonl`                  | The effort that applies, and a change of it. The session has no prompt.                    |
| `models.jsonl`                  | The run that lists the models with their efforts, and the permission modes.                |
| `leave-plan-mode.jsonl`         | `ExitPlanMode` with a plan, and the person refuses it. Written by hand.                     |
| `mcp-tool.jsonl`                | A tool of an MCP server that needs permission, and the person allows it. Written by hand.  |

The two `cancelled-while` sessions, the two plans, `effort.jsonl` and `models.jsonl` are of Claude Code 2.1.339. The others
are of 2.1.332.

## The two that are written by hand

Claude Code is not installed where T-0186 was done, so `leave-plan-mode.jsonl` and `mcp-tool.jsonl` record no session. Their
messages have the form of those in `permission-allowed.jsonl` and `permission-refused.jsonl`, with only a few members. The
rest comes from the documentation:

- The members `plan` and `planFilePath` in the input of `ExitPlanMode` are those that a hook gets
  ([`ExitPlanMode`](https://code.claude.com/docs/en/hooks#exitplanmode)). That a request for permission has them too is a guess.
  Without a plan, the request shows the arguments that came.
- The name of a tool of an MCP server is `mcp__<server>__<tool>`
  ([Match MCP tools](https://code.claude.com/docs/en/hooks#match-mcp-tools)), and its input is what the server defines.

Replace them with real ones when there is a Claude Code to record.

## What changed from the ones of Host

The lines and what they expect are the same. Their form is that of the SDK:

- `line` became `output`.
- `actions`, `arguments` and `environment` moved into `expect`, and so did the `offer` and the `input` of `models.jsonl`.
- `sent`, which is what a working client wrote for a command, became an `input` step after that command.
- `start` names the session, `session-1`.

Since T-0170 a session starts with `--thinking-display summarized`, which no recording had, so their thoughts have no
text. Since T-0022 the steps also expect the images that each model takes. No recording has a prompt with an image, because
Claude Code is not installed where that was written. The form of the message is that of the documentation of the Agent
SDK ([Send a follow-up with an image](https://code.claude.com/docs/en/agent-sdk/streaming-vs-single-mode)), and
`test/session/turn.test.ts` checks it.

Since T-0176 the driver asks for the parts of the context at the end of each turn. No recording has the answer, for the
same reason. `test/session/context-usage.test.ts` checks it in the form that the documentation gives
([`SDKControlGetContextUsageResponse`](https://code.claude.com/docs/en/agent-sdk/typescript#sdkcontrolgetcontextusageresponse)),
and `test/session/subagents.test.ts` checks the tool calls of a subagent.

Since T-0186 a request for permission also expects what it approves. The requests to run a command, to write a file and to
edit one are recorded. Those for a cell of a notebook are only in `test/session/permissions.test.ts`, in the form of
[`NotebookEditInput`](https://code.claude.com/docs/en/agent-sdk/typescript#notebookedit).

Since T-0201 a call of `Bash` also expects its command. Every one of them is recorded, and each is a single line with a
description. `test/session/commands.test.ts` checks a command of several lines, one without a description, and one of
[`Monitor`](https://code.claude.com/docs/en/agent-sdk/typescript#monitor), in the form of the documentation.

A session asks for its settings with `get_settings` when the person picked no effort. The driver started to do that after
most sessions were recorded, so only `effort.jsonl` has the answer. No `input` stands for the requests that start a
session, because the ones of Host do not have them either.

## How they were made

They were recorded with `--model haiku`, short prompts and an empty folder. The person's answers to the permission
requests and to the question were written by a script. `resumed-plan.jsonl` is the second of two runs, and the plan of its
`start` is the one that the session showed at the end of the first.

These things were replaced before the recordings were kept:

- The paths of the machine became `/work/project`, `/home/user`, `/home/user/.claude` and `/tmp/claude`.
- Identifiers became numbered ones, the same wherever the original repeats. Times became `2026-12-17T00:00:00.000Z`, and
  costs above zero `0.01`.
- The `signature` members, which hold encrypted reasoning, became `signature`.
- The answers to `get_settings` lost `effective` and `sources`, which hold the variables and the tokens of the person.
- The answers to `initialize` lost the account, the agents and the custom models of the owner's provider, and the `init`
  messages the plugins, the skills and the MCP servers.

No recording has an answer in the person's own words. The documentation of the Agent SDK puts that text where the label
of an option goes ([Handle approvals and user input](https://code.claude.com/docs/en/agent-sdk/user-input)), and
`test/session/questions.test.ts` checks it.
