import type { JsonValue } from "@jade/plugin-sdk/server";

import { Session } from "@jade/plugin-sdk/server";
import { Effect, Ref } from "effect";

/** A command of Pi: its type, and its members besides the identifier. */
type Command = { readonly type: string; readonly members: Readonly<Record<string, JsonValue>> };

/** The commands that the driver sends to Pi. */
export type Commands = Effect.Success<typeof makeCommands>;

const changeOfModel = "set_model";

const prompt = "prompt";

/**
 * Makes the commands of a session.
 *
 * Pi starts each command as it reads it, without waiting for the one before. It ends a change of model by setting the
 * thinking level to the person's default. That would replace a level that Pi got meanwhile, and a prompt could start on
 * the model before (T-0154). So the commands that depend on the model wait here until Pi answered the change.
 */
export const makeCommands = Effect.gen(function* () {
	const session = yield* Session;
	const lastNumber = yield* Ref.make(0);

	/** Whether Pi has not answered the last change of model yet. */
	const changingModel = yield* Ref.make(false);

	/** The commands that wait for that answer, in the order that Pi gets them. */
	const waiting = yield* Ref.make<ReadonlyArray<Command>>([]);

	/** Sends a command at once. Pi repeats its identifier in the answer. */
	const send = Effect.fnUntraced(function* (type: string, members: Command["members"] = {}) {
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

	return {
		send,

		/** Sends a command that must see the model and the thinking level that the commands before it set. */
		sendInOrder: Effect.fnUntraced(function* (type: string, members: Command["members"]) {
			yield* Ref.update(waiting, (commands) => [...commands, { type, members }]);
			yield* release;
		}),

		/** Pi answered a change of model, whether it accepted it or not. */
		modelAnswered: Effect.andThen(Ref.set(changingModel, false), release),

		/** Drops the prompt that waits, and says whether there was one. Pi never got it, so it has no run to abort. */
		dropPrompt: Ref.modify(waiting, (commands) => {
			const others = commands.filter((command) => command.type !== prompt);

			return [others.length < commands.length, others];
		}),
	};
});
