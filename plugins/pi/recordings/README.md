# Recordings of Pi

Sessions of Pi in RPC mode, copied from `crates/jade-plugin-pi/recordings` of Host at 1ba7fde. The steps are those of
`Recording` in `@jade/plugin-sdk/test`. What each step expects comes from the Rust plugin.

| File                          | What it holds                                                                          |
| ----------------------------- | -------------------------------------------------------------------------------------- |
| `text-and-tool-call.jsonl`    | Text, a `read` tool call and its result, usage, and the start of a session.            |
| `edit-and-write.jsonl`        | An `edit` and a `write` that Pi runs together, with thinking turned on.                |
| `cancel.jsonl`                | A turn that the person cancels while the text streams.                                 |
| `retry-after-error.jsonl`     | A provider that answers 529 once. Pi retries and settles.                              |
| `retry-exhausted.jsonl`       | A provider that always answers 529. Pi gives up after three tries.                     |
| `not-signed-in.jsonl`         | A configuration folder with no provider. Pi rejects the prompt.                        |
| `configuration.jsonl`         | A change of model, a change of thinking level, and a model that does not exist.        |
| `resumed-configuration.jsonl` | A session that resumes on its model and level, with a prompt right after.              |
| `extension-dialogs.jsonl`     | An extension command that opens `select`, `confirm`, `input` and `editor`.             |
| `models.jsonl`                | The walk through the models, with the thinking levels of each one.                     |
| `images.jsonl`                | Two pictures: one after a question, and one without a text.                            |
| `codemode.jsonl`              | A script that reads three files, thoughts, and what fills the context.                 |
| `compaction.jsonl`            | The same session resumed. Pi compacts it twice.                                        |
| `command.jsonl`               | A command of three lines.                                                              |
| `command-in-a-script.jsonl`   | A script that runs a command of two lines.                                             |

`resumed-configuration.jsonl`, `models.jsonl`, `images.jsonl`, `codemode.jsonl`, `compaction.jsonl` and the two of commands
are of Pi 1.10.0, and the others of 1.8.0. Since T-0022 the steps also expect the images that each model takes, and the options again after a
model that Pi refused. Since T-0176 they expect the parts of the context. Since T-0161 the sessions that resume expect
`--session-id`, and were recorded with `--session`, which reads the same file.

## How they were made

They were recorded with the cheapest model of the owner's provider and short prompts. The two retries come from a local
server that imitates the Responses API of the provider. The dialogs come from a small extension with one command that calls
each dialog method of `ctx.ui`.

`codemode.jsonl`, `compaction.jsonl` and `resumed-configuration.jsonl` are one session of Claude Haiku 5.5 and what came of
it, through the driver of this plugin, with `codemode` as the only extension and one skill. Their `time` is the one when
the line came. For `compaction.jsonl`, the settings of the project made Pi compact at 5,500 tokens.

`models.jsonl` has no account behind it: Pi lists the models of a provider when it finds a key, and these keys were none.
Its settings had `low` for every model and `high` for `xai/grok-4.5`. The recording ends with the offer.

`images.jsonl` comes from the driver of this plugin and Claude Haiku 5.5, without extensions, skills and tools. The
pictures were drawn for it: a red circle on white, and a yellow triangle on blue. Its list of models was cut to two, and
its provider keeps its name.

The two of commands come from the driver of this plugin and Claude Haiku 5.5, with `bash` as the only tool, and `codemode` in
the second one.

These things were replaced before the recordings were kept:

- The paths of the machine became `/home/user/project`, `/home/user/.pi/agent` and
  `/usr/local/lib/node_modules/@earendil-works/pi-coding-agent`.
- The provider became `example`, `Example Router` and `https://models.example.com/v1`, except in the sessions of Claude
  Haiku 5.5.
- The system message lost its sections and its list of tools, except in the three sessions from T-0176.
- The `thinkingSignature` members, which hold encrypted reasoning, were removed.
- In the three sessions of Claude Haiku 5.5 from T-0176, the instructions of the owner became a text of the same length.
- In those three and the two of commands, the list of models was cut to two, and the `toolcall_delta` lines were removed,
  which the driver does not read.

Each `input` is a message that the driver sent and that Pi took when the session was recorded.
