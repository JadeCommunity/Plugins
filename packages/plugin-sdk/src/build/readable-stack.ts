import { SourceMap } from "node:module";

/**
 * Puts the places in the sources of the plugin in a stack that names those of its `server.js`, such as the ones in the log
 * of the host. `sourceMap` is the content of `server.js.map`. A place that the map does not know stays.
 */
export function readableStack(stack: string, sourceMap: string): string {
	const map = new SourceMap(JSON.parse(sourceMap));

	return stack.replaceAll(/\bserver\.js:(\d+):(\d+)/g, (place, line, column) => {
		// The map counts from 0, and a stack from 1.
		const entry = map.findEntry(Number(line) - 1, Number(column) - 1);

		if (!("originalSource" in entry)) return place;

		return `${entry.originalSource}:${entry.originalLine + 1}:${entry.originalColumn + 1}`;
	});
}
