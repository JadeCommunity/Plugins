import { openUnion } from "@jade/plugin-sdk/contract";
import { Agent, Plugin, Programs, Session, SignIn, Support } from "@jade/plugin-sdk/server";
import { Clock, Effect, Option } from "effect";

/** Each kind makes the driver do something that depends on the engine, or on the host. */
const Message = openUnion("type", {
	fail: {},
	later: {},
	log: {},
	signal: {},
	time: {},
	urls: {},
});

function failInside(): never {
	throw new Error("a mistake in a function");
}

const agent = Agent.make(
	{ identifier: "fixture", message: Message },
	{
		detect: () => {
			return Effect.gen(function* () {
				const programs = yield* Programs;
				const path = yield* programs.find("fixture");
				const { standardOutput } = yield* programs.run("fixture", ["--version"], {
					timeout: "1 second",
					outputBytes: 10,
				});

				return {
					version: `${Option.getOrElse(path, () => "nowhere")} ${standardOutput}`,
					signIn: SignIn.SignedIn(),
					support: Support.Supported(),
				};
			}).pipe(
				Effect.catch(({ message }) => {
					const support = Support.Unsupported({ hint: message });

					return Effect.succeed({ signIn: SignIn.Unknown(), support });
				}),
			);
		},

		session: Effect.fnUntraced(function* () {
			const session = yield* Session;

			return {
				arguments: [],
				onPrompt: (content) => session.send(content),
				onCancel: Effect.void,

				onMessage: Effect.fnUntraced(function* (message) {
					switch (message.type) {
						case "fail":
							return yield* Effect.sync(failInside);
						case "later":
							return yield* session
								.send("late")
								.pipe(Effect.delay("5 millis"), Effect.forkScoped({ startImmediately: true }), Effect.asVoid);
						case "log":
							yield* Effect.logDebug("not shown");
							yield* Effect.log("shown");

							return yield* Effect.logError("broken");
						case "signal":
							return yield* Effect.tryPromise((signal) => {
								return new Promise((resolve) => {
									signal.addEventListener("abort", () => resolve(undefined));
								});
							}).pipe(
								Effect.timeoutOption("5 millis"),
								Effect.orDie,
								Effect.andThen((value) => session.send(Option.isNone(value) ? "aborted" : "done")),
							);
						case "time":
							return yield* session.send(yield* Clock.currentTimeMillis);
						case "urls":
							return yield* session.send("URL" in globalThis);
					}
				}),
			};
		}),

		offer: () => Effect.succeed({ arguments: [], messages: [], onMessage: () => Effect.succeedNone }),
	},
);

export const plugin = Plugin.make({ agents: [agent] });
