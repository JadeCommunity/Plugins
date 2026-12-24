import { Cause, Inspectable, Logger, References } from "effect";

/**
 * Writes what Effect logs to the log of the plugin, at its level.
 *
 * The host writes the time, the level and the plugin before each entry, so the text has only the message, its cause and
 * its annotations.
 */
export const pluginLogger = Logger.withLeveledConsole(
	Logger.make<unknown, string>(({ message, cause, fiber }) => {
		const values = Array.isArray(message) ? message : [message];
		const parts = values.map((value) => Inspectable.toStringUnknown(value));

		if (cause.reasons.length > 0) parts.push(Cause.pretty(cause));

		const annotations = Object.entries(fiber.getRef(References.CurrentLogAnnotations));

		for (const [name, value] of annotations) parts.push(`${name}=${Inspectable.toStringUnknown(value)}`);

		return parts.join(" ");
	}),
);
