# The SDK of Jade plugins

An author writes a plugin in TypeScript with Effect 4 and this package (D-0112). It has one part for each place where the
code of a plugin runs, and a plugin imports only the parts that it uses.

| Part                        | What it holds                                                                |
| --------------------------- | ---------------------------------------------------------------------------- |
| `@jade/plugin-sdk/contract` | the types of the session model, and schemas for what the host gives a plugin |

## The contract

The types of the session model are those of `jade-protocol` in Host (D-0071), as a plugin meets them:

- What a plugin gives to the host is a type, such as `SessionUpdate` and `Question`. The members that the host or the SDK
  fills in are left out, and a value that the protocol does not have does not compile.
- What the host gives to a plugin is a schema too, such as `QuestionAnswer`. A newer host can send a kind that the plugin
  does not know. It decodes to `{ type: "unrecognized" }`, and a later value of an enumeration stays as it came.

`openUnion` and `openEnumeration` make schemas that take later kinds and values. They serve for the messages of an agent
too.

The requests between the server and the client of a plugin will belong here as well. `wit/host.wit` has nothing yet that
carries them.

## The generated types

The files in `src/**/generated/` come from Host at the revision in `host.json`: the session model from the JSON Schema of
the protocol, and the interfaces of the host from `wit/host.wit`. Nobody edits them. `plugins:check` generates them again
and fails when they differ.

To move to another revision, change `host.json`, run `devenv tasks run plugins:generate` and read the difference. The
generator stops at a schema that it does not know, so that nothing of the protocol gets lost.
