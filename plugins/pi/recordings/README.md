# Recordings of Pi

Sessions of Pi 1.8.0 in RPC mode, copied from `crates/jade-plugin-pi/recordings` of Host. Its README says how they were
made and what was replaced in them. The steps are those of `Recording` in `@jade/plugin-sdk/test`.

| File                       | What it holds                                                                    |
| -------------------------- | -------------------------------------------------------------------------------- |
| `text-and-tool-call.jsonl` | Text, a `read` tool call and its result, usage, and the start of a session.      |
| `cancel.jsonl` | A turn that the person cancels while the text streams. |
| `retry-after-error.jsonl` | A provider that answers 529 once. Pi retries and settles. |
| `models.jsonl`             | The run that lists the models of Pi, with the thinking level that each starts on. |

One thing changed: the last step of `models.jsonl` expects the whole offer, where the one of Host has only its models.
