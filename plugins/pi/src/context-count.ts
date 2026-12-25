import type { ConversationMessage, ToolDeclaration } from "./messages.ts";
import type { ContextPart } from "@jade/plugin-sdk/contract";

import { fitParts } from "@jade/plugin-sdk/contract";
import { Predicate } from "effect";

/**
 * Counts what fills the context of a session, for each kind of thing in it.
 *
 * Pi says how many tokens the model read and wrote for each answer, and nothing about what they were. So the count goes
 * from answer to answer:
 *
 * - The tokens that a request has more than the one before are what came in between. They are shared out among those
 *   messages by their lengths. Between two answers there is often nothing but the results of tools, so these are exact.
 * - The tokens of an answer are what the model wrote. The provider often counts the thoughts, and the text and the tool
 *   calls share the rest by their lengths.
 *
 * What stays an estimate is how the first request divides into the prompt, the tools, the instructions and the skills,
 * which come together. The count holds numbers only, and no text of the session.
 */
export type Count = {
	/** What the context held after the last answer. It adds up to the total that Pi gave for that answer. */
	readonly known: Tokens;

	/** What came since then, estimated from its length. */
	readonly added: Tokens;

	/** How many tokens of the known messages are thoughts, which some providers leave out of later requests. */
	readonly thoughts: number;

	/** The model of the last answer. */
	readonly model?: string | undefined;
};

type Kind = (typeof kinds)[number];

type Tokens = Readonly<Partial<Record<Kind, number>>>;

/** The kinds of the parts, in the order that the person sees them. */
const kinds = [
	"systemPrompt",
	"systemTools",
	"mcpTools",
	"projectInstructions",
	"skills",
	"messages",
	"toolUses",
] as const;

/** How many characters Pi takes for a token when it estimates, and how many tokens for an image. */
const charactersPerToken = 4;
const tokensPerImage = 1200;

/** The section of the prompt that declares the tools for the scripts of `codemode`. */
const scriptTools = "codemode";

/** The sections of the prompt that are not a part of the prompt of the system. */
const sectionKinds = new Map<string, Kind>([
	["tools", "systemTools"],
	[scriptTools, "systemTools"],
	["mcp_servers", "mcpTools"],
	["project_context", "projectInstructions"],
	["skills", "skills"],
]);

/** The count of a context that holds nothing yet. */
export const emptyCount: Count = { known: {}, added: {}, thoughts: 0 };

/** The count of a context that holds `messages`, as a resumed session or one after a compaction does. */
export function countOf(messages: ReadonlyArray<ConversationMessage>): Count {
	const compaction = messages.findLast(({ role }) => role === "compactionSummary")?.timestamp ?? -Infinity;

	return messages.reduce((count, message) => {
		// An answer from before the compaction has the total of the context that Pi left.
		return (message.timestamp ?? 0) > compaction ? withMessage(count, message) : withEstimate(count, message);
	}, emptyCount);
}

/** The count after a message came. An answer of the model settles what the messages before it take. */
export function withMessage(count: Count, message: ConversationMessage): Count {
	const { totalTokens = 0, output = 0 } = message.usage ?? {};

	if (message.role !== "assistant" || totalTokens === 0) return withEstimate(count, message);

	const answer = answerTokens(message, output);
	const request = withRequest(count, message.model ?? undefined, totalTokens - output);

	return { ...request, known: sum(request.known, answer.tokens), thoughts: request.thoughts + answer.thoughts };
}

/** The tokens that the context holds, when the model gave an answer in it. */
export function totalOf({ known }: Count): number | undefined {
	return Math.round(sizeOf(known)) || undefined;
}

/** The parts of a context that holds `total` tokens. */
export function partsOf(count: Count, total: number): ContextPart[] {
	const tokens = sizeOf(count.known) > 0 ? count.known : count.added;

	return fitParts(
		kinds.map((kind) => ({ kind, tokens: tokens[kind] ?? 0, estimated: true })),
		total,
	);
}

function withEstimate(count: Count, message: ConversationMessage): Count {
	return { ...count, added: sum(count.added, messageTokens(message)) };
}

/** The count after a request of `tokens` to `model`, which held what the count knows and what came since. */
function withRequest(count: Count, model: string | undefined, tokens: number): Count {
	const { known, added, thoughts } = count;
	const room = tokens - sizeOf(known);
	const spoken = (added.messages ?? 0) + (added.toolUses ?? 0);

	// Some providers leave the thoughts of the earlier turns out, and the request then grows less than what came.
	const forgotten = Math.min(Math.max(spoken - room, 0), thoughts);
	const isSameModel = count.model === undefined || count.model === model;

	if (isSameModel && room + forgotten >= 0) {
		const kept = sum(known, { messages: -forgotten });

		return {
			known: sum(kept, sizeOf(added) > 0 ? scaled(added, room + forgotten) : { messages: room + forgotten }),
			added: {},
			thoughts: thoughts - forgotten,
			model,
		};
	}

	// Another model counts in other tokens, or Pi took something out. The proportion is all that is left to know.
	const all = sum(known, added);

	return { known: scaled(all, tokens), added: {}, thoughts: (thoughts * tokens) / Math.max(sizeOf(all), 1), model };
}

/** What the `output` tokens of an answer are, and how many of them are thoughts. */
function answerTokens({ content, usage }: ConversationMessage, output: number) {
	const { thinking, text, calls } = lengthsOf(content);
	const counted = Math.min(usage?.reasoning ?? 0, output);

	// The text of a thought can be a summary, so its length counts only when the provider does not count the thoughts.
	const thoughts = counted || share(output, thinking, thinking + text + calls);
	const toolUses = share(output - thoughts, calls, text + calls);

	return { tokens: { messages: output - toolUses, toolUses }, thoughts };
}

/** What a message takes in the context, estimated from its length. */
function messageTokens(message: ConversationMessage): Tokens {
	const { thinking, text, calls, images } = lengthsOf(message.content);
	const tokens = estimate(thinking + text) + images * tokensPerImage;

	switch (message.role) {
		case "system":
			return sum({ systemPrompt: tokens }, systemTokens(message));
		case "toolResult":
			return { toolUses: tokens };
		case "bashExecution":
			return message.excludeFromContext ? {} : { messages: estimate(`${message.command}${message.output}`.length) };
		default:
			return { messages: tokens + estimate(message.summary?.length ?? 0), toolUses: estimate(calls) };
	}
}

/** How many characters of a message are thoughts, text and tool calls, and how many images it has. */
function lengthsOf(content: ConversationMessage["content"] = []) {
	const blocks = Predicate.isString(content) ? [{ type: "text", text: content } as const] : content;
	const lengths = { thinking: 0, text: 0, calls: 0, images: 0 };

	for (const block of blocks) {
		if (block.type === "thinking") lengths.thinking += block.thinking.length;

		if (block.type === "text") lengths.text += block.text.length;

		if (block.type === "toolCall") lengths.calls += block.name.length + lengthOf(block.arguments);

		if (block.type === "image") lengths.images += 1;
	}

	return lengths;
}

/** What the sections of the prompt and the tools take that a message of the system adds. */
function systemTokens({ sections = {}, toolsAdded = [] }: ConversationMessage): Tokens {
	const texts = Object.entries(sections).map(([name, text]): Tokens => {
		return { [sectionKinds.get(name) ?? "systemPrompt"]: estimate(text?.length ?? 0) };
	});

	// With the setting `codemode.mode` at `only`, this section declares the tools and the model gets no other declaration.
	const declared = sections[scriptTools] ?? "";
	const sent = toolsAdded.filter(({ name }) => !declared.includes(`### \`${name}\``));

	const tools = sent.map((tool): Tokens => {
		return { [tool.name.startsWith("mcp__") ? "mcpTools" : "systemTools"]: estimate(declarationLength(tool)) };
	});

	return sum(...texts, ...tools);
}

function declarationLength({ name, description = "", parameters }: ToolDeclaration): number {
	return name.length + description.length + lengthOf(parameters);
}

/** The length of a value as JSON. */
function lengthOf(value: unknown): number {
	return JSON.stringify(value)?.length ?? 0;
}

function estimate(characters: number): number {
	return characters / charactersPerToken;
}

/** The share of `part` in `total`, when `whole` is all that shares it. */
function share(total: number, part: number, whole: number): number {
	return whole === 0 ? 0 : (total * part) / whole;
}

function scaled(tokens: Tokens, total: number): Tokens {
	const size = sizeOf(tokens);

	return mapTokens((kind) => share(total, tokens[kind] ?? 0, size));
}

function sum(...all: ReadonlyArray<Tokens>): Tokens {
	return mapTokens((kind) => all.reduce((tokens, one) => tokens + (one[kind] ?? 0), 0));
}

function mapTokens(tokensOf: (kind: Kind) => number): Tokens {
	return Object.fromEntries(kinds.map((kind) => [kind, tokensOf(kind)]));
}

function sizeOf(tokens: Tokens): number {
	return kinds.reduce((size, kind) => size + (tokens[kind] ?? 0), 0);
}
