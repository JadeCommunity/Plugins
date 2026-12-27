# The SDK of Jade plugins

An author writes a plugin in TypeScript with Effect 4 and this package (D-0112). It has one part for each place where the
code of a plugin runs, and a plugin imports only the parts that it uses.

| Part                        | What it holds                                                                |
| --------------------------- | ---------------------------------------------------------------------------- |
| `@jade/plugin-sdk/server`   | what the server side of a plugin is made of                                  |
| `@jade/plugin-sdk/contract` | the types of the session model, and schemas for what the host gives a plugin |
| `@jade/plugin-sdk/build`    | the configuration of tsdown that makes `server.js`                           |
| `@jade/plugin-sdk/test`     | a host for tests, and the recordings of an agent                             |

## A plugin

The module `src/server.ts` exports the server side of the plugin as `plugin`, and its `plugin.toml` has
`exports = ["driver"]`. This one drives an agent that reads and writes one JSON message in each line:

```ts
import { openUnion } from "@jade/plugin-sdk/contract";
import { Agent, Plugin, Programs, Session, SignIn, Support } from "@jade/plugin-sdk/server";
import { Effect, Option, Ref, Schema } from "effect";

/** What the agent writes. */
const Message = openUnion("type", {
	text: { text: Schema.String },
	done: {},
	models: { names: Schema.Array(Schema.String) },
});

const detect = Effect.fn("detect")(
	function* () {
		const programs = yield* Programs;
		const { standardOutput } = yield* programs.run("agent", ["--version"], { timeout: "5 seconds", outputBytes: 1024 });

		return { version: standardOutput.trim(), signIn: SignIn.Unknown(), support: Support.Supported() };
	},
	Effect.catch(() => Effect.succeed({ signIn: SignIn.Unknown(), support: Support.Supported() })),
);

const agent = Agent.make(
	{ identifier: "agent", message: Message },
	{
		detect,

		session: Effect.fnUntraced(function* (start) {
			const session = yield* Session;
			const answers = yield* Ref.make(0);

			return {
				arguments: start.agentSession === undefined ? ["--json"] : ["--json", "--resume", start.agentSession],

				onPrompt: (content) => session.send({ type: "prompt", content }),

				onCancel: session.send({ type: "cancel" }),

				onMessage: Effect.fnUntraced(function* (message) {
					if (message.type === "done") return yield* session.endTurn("turnEnded");

					if (message.type !== "text") return;

					const number = yield* Ref.updateAndGet(answers, (last) => last + 1);

					yield* session.publish({
						kind: "session/message",
						message: `answer-${number}`,
						role: "assistant",
						content: [{ type: "text", text: message.text }],
					});
				}),
			};
		}),

		offer: () =>
			Effect.succeed({
				arguments: ["--json"],
				messages: [{ type: "models" }],
				onMessage: (message) => {
					if (message.type !== "models") return Effect.succeedNone;

					return Effect.succeed(Option.some({ models: message.names.map((name) => ({ name, value: name })) }));
				},
			}),
	},
);

export const plugin = Plugin.make({ agents: [agent] });
```

### A plugin with a view of changes

A plugin can show what changed where a session works, and needs no agent for it. Its `plugin.toml` has
`interfaces = ["background-programs"]` and a view:

```toml
[[views]]
kind = "changes"
name = "Changes"
icon = "icon.svg"
```

The client draws the view, and the plugin gives the data:

```ts
import { BackgroundPrograms, FileChangeContent, Plugin } from "@jade/plugin-sdk/server";
import { Effect } from "effect";

export const plugin = Plugin.make({
	changes: {
		look: Effect.fnUntraced(function* ({ folder, edited }) {
			const programs = yield* BackgroundPrograms;
			const { standardOutput } = yield* programs.run("git", ["diff", "--name-only", "-z", "HEAD"], { folder });
			const paths = standardOutput.split("\0").slice(0, -1);
			const isEdited = (path: string) => edited.includes(`${folder}/${path}`);

			const listOf = (some: string[]) => {
				const files = some.map((path) => ({ path, change: "modified" as const, linesAdded: 0, linesRemoved: 0 }));

				return { files, count: files.length, linesAdded: 0, linesRemoved: 0 };
			};

			const repository = {
				folder,
				name: "The project",
				comparedWith: "HEAD",
				edited: listOf(paths.filter(isEdited)),
				others: listOf(paths.filter((path) => !isEdited(path))),
			};

			return { marks: { linesAdded: 0, linesRemoved: 0 }, repositories: [repository] };
		}),

		readFile: Effect.fnUntraced(function* ({ repository, path }) {
			const programs = yield* BackgroundPrograms;
			const { output } = yield* programs.keep("git", ["diff", "HEAD", "--", path], { folder: repository });

			return FileChangeContent.Patch(output);
		}),
	},
});
```

The host decides when to look, and gives each look everything that it needs, so a plugin works without a memory. It waits
30 seconds. The person reads the message of an error.

`BackgroundPrograms` runs programs beside the plugin, in a folder that the host allows. `run` gives what a program wrote.
`keep` leaves a large output in the host, which gives it to the client without a way through the plugin. Both fail with
`BackgroundProgramFailed`, whose `reason` says what happened.

A look goes on from one program to the next in several calls of the host. It must wait for nothing but programs: a timer
stops when a call ends. `plugins/git` is a longer example.

A look with an empty `folder` says that the session is gone. A plugin that keeps something about sessions forgets it then,
and starts no program.

### A plugin that knows repositories

Jade makes worktrees for sessions and takes them away, and a plugin tells it what there is and what would be lost. Its
`plugin.toml` has `interfaces = ["background-programs"]` and `exports = ["worktree-events"]`:

```ts
import { BackgroundPrograms, Plugin } from "@jade/plugin-sdk/server";
import { Effect } from "effect";

export const plugin = Plugin.make({
	worktrees: {
		list: (folder) => Effect.succeed({ repositories: [{ folder, hasProject: true, worktrees: [] }] }),

		check: Effect.fnUntraced(function* ({ folder }) {
			const programs = yield* BackgroundPrograms;
			const { standardOutput } = yield* programs.run("git", ["status", "--porcelain", "-z", "--ignored"], { folder });
			const count = standardOutput.split("\0").length - 1;

			return { holds: count === 0 ? [] : [{ kind: "files", count }] };
		}),
	},
});
```

An answer without a reason to keep the worktree lets Jade take it away. So what a plugin cannot find out is a reason with a
`problem`, or an error. This part answers as a view does, and one plugin can have both.

### A larger agent

`plugins/pi` is a longer example of an agent. Its `detect` uses `supportSince`, which compares the version of an agent with the oldest
one that the plugin supports. A program gets 10 seconds and 4096 bytes of output when `Programs.run` has no other limits.

### Errors

A function of a plugin has no error in its type, so TypeScript asks for an answer to each one that can happen.
`Programs.run` fails with `ProgramFailed`, whose `reason` is `not-declared`, `not-found`, `timed-out` or
`output-too-large`. For an error that nothing can handle, `Effect.orDie` fails the call on purpose.

A call that fails ends its session: the host shows the message of the error to the person, stops the agent and calls
`onExit`. Nothing that the call sent or published reaches anyone. The other sessions go on. The message and the stack go
to `logs/plugins.log` in the state directory of the host.

### Images

A prompt can have images between its texts, and `onPrompt` gets their bytes in base64. The host sends one only when the
driver said that the model of the session takes its media type. A model says so with a member such as
`images: { mediaTypes: ["image/png", "image/jpeg"] }`, both in the offer and in the choices of the option of category
`model`. One without that member takes none. The clients show it to the person before they send.

The host judges a prompt by the model that the person picked last, before the agent answered the change. A driver
therefore publishes the options again when the agent refuses it.

The host checked the bytes of an image: they are of its media type and at most 8 MiB. A prompt takes at most 12 MiB as
JSON, and that fits in the memory of a plugin with the copies that `JSON.stringify` and `session.send` make.

### Permission requests

A person can only judge what the request shows, so `session.askPermission` takes more than a title:

- `detail` is what the agent says about the request, such as the description of a command. Do not make it the title, because
  it can say something else than what the tool does.
- `content` lists what the person allows: a `change` of a file, a `plan` in Markdown, and the `arguments` of the call as JSON
  with a line for each. Put in the arguments what nothing else of the request shows, also a member that you do not know.

A `change` says with its `scope` where the new text goes. Leave `oldText` out when the agent does not say what the file holds
there, as for a file that it writes whole. An empty one says that the change only adds.

Do not publish the change with `session/diff` before the tool ran. It would count in the lines of the session, and stay in
the conversation after the person refused it.

The host keeps 128 KiB of the texts of a request and says how much is missing. A driver need not shorten them. One that gets
a text from its agent already cut says so with `charactersLeftOut`.

### The context

A driver says with `session/usage` how many tokens the context holds, and with its `parts` what they are, such as the
messages or the tools. The parts have to add up to `usedTokens`. `fitParts` of `@jade/plugin-sdk/contract` shares a total
out among parts of which the driver knows only the proportion. A part whose tokens the agent did not count says
`estimated: true`. For something that no kind fits, there is the kind `other` with a name.

### Commands

A tool call that runs a command gives it in `command`, with every line of it, as the agent gave it to the shell. What the
agent says about the command, such as the description that the model of Claude Code writes, goes into `description` there.
Give both also when the `title` has one of them, because a client cannot tell from a title which one it is.

The host keeps 128 KiB of a command and says how much is missing. A driver need not shorten it.

### Tools inside tools

A tool call that runs inside another one names it with `parent`, such as a tool that a script calls or one of a subagent.
The category `runTools` is for a tool that does nothing but run others. A client can leave its call out and show what it
ran.

### Thoughts

The host notes when the pieces of a thought came, and a client shows how long it took. When the agent says that a thought
started before it gives any text of it, the first piece says so with `startedAt`. Some providers give the whole text at
once, at the end.

### Messages of the agent

The host gives the driver each line that the agent writes. The SDK reads it as JSON, decodes it with the schema in `message`
and calls `onMessage`. An agent changes without the plugin, so no line fails a call:

- A kind that `openUnion` does not know comes as `{ type: "unrecognized" }`.
- A line that is not JSON is ignored.
- A line of a known kind whose members do not fit is ignored too, with a warning in the log, once for each problem.

An agent can promise less about some members, and the driver then wants to read the rest:

- `maybe(schema)` is a member that the agent leaves out or writes as null.
- `whenFits(schema)` is a member that counts as missing when it does not fit.
- `itemsThatFit(schema)` is a list without the items that do not fit.
- `textsOf(value)` gives the members of a value that are texts, such as those of the input of a tool.

Name only the members that the driver reads. In the runner, decoding a line of Pi takes about 18 µs, of which `JSON.parse` is
6, and a whole call for a piece of streamed text takes about 0.1 ms.

### The models of an agent

`offer` runs the agent once, without a session, for its models and permission modes. The host writes `messages` to it and
gives each answer to `onMessage`. When the driver needs to know more, such as something about each model of a list,
`Listing.send` asks for it. The run ends with the offer, and after 30 s without one.

### The state of a session

`session` runs when a session starts or resumes. What it makes is the state of that session, such as a `Ref`, and the
functions that it returns hold on to it from call to call. Each session has its own, and it goes away after `onExit`.

A driver with more than a few values divides them into parts. Each part is a service with a layer, as the guide of Effect
says, and it can use `Session` and the other parts. `withParts(effect, layer)` makes them for one session, and they end
after `onExit`, with their finalizers. `Effect.provide` would end them as soon as the session is open.

That state is only in memory, in one instance of the plugin for all its sessions:

- A call that takes longer than 10 s or fills the 160 MB of memory costs the instance. The host then ends every session of
  the plugin with an error, and makes a new instance for the next call.
- When the person opens a session again, `session` runs with nothing but what is in `start`: `agentSession` and the last
  `plan`. A driver asks the agent for the rest.
- Detection and the listing of models run in another instance, which shares nothing with the sessions. A variable of a
  module is therefore no place to pass something from one to the other.

### Work that takes longer than a call

Code of a plugin runs only while the host waits for an answer. The SDK gives the answer when the effect ended, together
with the fibers that it started with `Effect.forkChild`, so nothing gets lost on the way.

A driver that wants a fiber to outlive the call says so with `Effect.forkScoped`. The fiber then belongs to the session,
and `onExit` interrupts it. It goes on only while the host calls the plugin, for any session: once the answer is given, it
stops where it is until the next call. The call that forks it can even end before it starts, unless
`startImmediately: true` runs it at once until it first waits. What it publishes goes out with the next answer of its own
session, which can be much later. A fiber of `Effect.forkDetach` goes on in the same way, and nothing interrupts it.

`Programs.run` blocks the whole plugin while the program runs, with every fiber and timer. A driver has no `Programs`, and
asking for it does not compile.

### What the runner has

The code runs in `jade-runner` of Host, a QuickJS without Node, Bun or a browser. Extend `tsconfig.plugin.json`, and
TypeScript knows only the globals that exist there. The SDK adds `AbortController`, which Effect needs for a promise that
takes a signal. There is no `Intl`, `URL` or `crypto`.

`Effect.log` writes to `logs/plugins.log` too, at its level.

## The build

A plugin is built with [tsdown](https://tsdown.dev), and the SDK has its configuration. This is a whole `tsdown.config.ts`:

```ts
import { serverConfiguration } from "@jade/plugin-sdk/build";

export default serverConfiguration();
```

A plugin with a view of changes writes `serverConfiguration({ changes: true })`, and one that knows repositories
`serverConfiguration({ worktrees: true })`. With both, it names both.

`tsdown` then bundles `src/server.ts` with everything it uses into `dist/server.js`. The only imports that can stay are
those of the host, which the SDK makes. The build fails for any other, such as `node:fs`, and names the module and the file that
imports it. `devenv tasks run plugins:build` builds every plugin of this repository.

The bundle is not minified. `logs/plugins.log` names lines of `server.js`, and `readableStack` puts the lines of the
sources in their place, with `dist/server.js.map`. The same sources give the same bytes on every machine and in every
folder.

## Tests

`TestHost` calls a plugin as the host does and gives what the plugin asked for, with its JSON decoded. The programs that
the plugin runs are functions of the test. `background` runs the programs beside the plugin, for a view of changes and for
repositories, and `programsOfMachine` takes those of this machine.

- `TestHost.inBun(plugin)` runs the sources in Bun. The error of a plugin is the one that it threw, and a debugger works.
- `TestHost.inRunner(folder)` builds the plugin in a folder, once for all the tests, and runs its `server.js` in
  `jade-runner`, at the revision of Host in `host.json`. It finds what Bun hides, such as a global that the runner lacks or a timer that stops between two calls.
  A stack names the lines of the sources. `devenv tasks run plugins:runner` builds the runner, and `plugins:test` runs it
  first.

Bun executes the runner too, so the limits of the host are missing: a loop does not end, and memory grows.

`Recording` reads a session of an agent that was written down as JSON Lines, plays it and gives the steps on which the
plugin did something else than expected. Its documentation describes the steps. `plugins/pi/test/recordings.test.ts` plays
those of Pi in both places. The one with 41 steps takes 8 ms in Bun and 64 ms in the runner, of which 50 are the start of
the first instance. In a process that is warm it takes 1 ms and 21 ms.

A new recording needs no `expect`. `Recording.writeExpected` writes what the plugin does into its steps, and
`devenv tasks run plugins:expect --input recording=plugins/pi/recordings/cancel.jsonl` does it in this repository. Read
what it wrote: a plugin that is wrong writes its own mistakes.

## The contract

The types of the session model are those of `jade-protocol` in Host (D-0071), as a plugin meets them:

- What a plugin gives to the host is a type, such as `SessionUpdate` and `Question`. The members that the host or the SDK
  fills in are left out, and a value that the protocol does not have does not compile.
- What the host gives to a plugin is a schema too, such as `QuestionAnswer`. A newer host can send a kind that the plugin
  does not know. It decodes to `{ type: "unrecognized" }`, and a later value of an enumeration stays as it came.

The requests between the server and the client of a plugin will belong here as well. `wit/host.wit` has nothing yet that
carries them.

## The generated types

The files in `src/**/generated/` come from Host at the revision in `host.json`: the session model from the JSON Schema of
the protocol, and the interfaces of the host from `wit/host.wit`. Nobody edits them. `plugins:check` generates them again
and fails when they differ.

To move to another revision, change `host.json`, run `devenv tasks run plugins:generate` and read the difference. The
generator stops at a schema that it does not know, so that nothing of the protocol gets lost. The next run of the tests
builds the runner of that revision.
