import type { JsonValue } from "@jade/plugin-sdk/server";

import { Session } from "@jade/plugin-sdk/server";
import { Context, Effect, Layer, Ref } from "effect";

/** The members of a command, besides its type and its identifier. */
type Members = Readonly<Record<string, JsonValue>>;

type Command = { readonly type: string; readonly members: Members };

const changeOfModel = "set_model";

const prompt = "prompt";

/**
 * The commands that the driver sends to Pi.
 *
 * Pi starts each command as it reads it, without waiting for the one before. It ends a change of model by setting the
 * thinking level to the person's default. That would replace a level that Pi got meanwhile, and a prompt could start on
 * the model before (T-0154). So the commands that depend on the model wait here until Pi answered the change.
 */
export class Commands extends Context.Service<
	Commands,
	{
		/** Sends a command at once. Pi repeats its identifier in the answer. */
		readonly send: (type: string, members?: Members) => Effect.Effect<void>;

		/** Sends a command that must see the model and the thinking level that the commands before it set. */
		readonly sendInOrder: (type: string, members: Members) => Effect.Effect<void>;

		/** Pi answered a change of model, whether it accepted it or not. */
		readonly modelAnswered: Effect.Effect<void>;

		/** Drops the prompt that waits, and says whether there was one. Pi never got it, so it has no run to abort. */
		readonly dropPrompt: Effect.Effect<boolean>;
	}
>()("@jade/pi/session/Commands") {
	public static readonly layer = Layer.effect(
		Commands,
		Effect.gen(function* () {
			const session = yield* Session;
			const lastNumber = yield* Ref.make(0);

			/** Whether Pi has not answered the last change of model yet. */
			const changingModel = yield* Ref.make(false);

			/** The commands that wait for that answer, in the order that Pi gets them. */
			const waiting = yield* Ref.make<ReadonlyArray<Command>>([]);

			const send = Effect.fnUntraced(function* (type: string, members: Members = {}) {
				const number = yield* Ref.updateAndGet(lastNumber, (last) => last + 1);

				yield* session.send({ id: `jade-${number}`, type, ...members });
			});

			/** Sends the commands that wait, up to the next change of model, which goes too. */
			const release = Effect.gen(function* () {
				while (!(yield* Ref.get(changingModel))) {
					const [next, ...later] = yield* Ref.get(waiting);

					if (next === undefined) return;

					yield* Ref.set(waiting, later);
					yield* Ref.set(changingModel, next.type === changeOfModel);
					yield* send(next.type, next.members);
				}
			});

			return Commands.of({
				send,

				sendInOrder: Effect.fnUntraced(function* (type, members) {
					yield* Ref.update(waiting, (commands) => [...commands, { type, members }]);
					yield* release;
				}),

				modelAnswered: Effect.andThen(Ref.set(changingModel, false), release),

				dropPrompt: Ref.modify(waiting, (commands) => {
					const others = commands.filter((command) => command.type !== prompt);

					return [others.length < commands.length, others];
				}),
			});
		}),
	);
}
