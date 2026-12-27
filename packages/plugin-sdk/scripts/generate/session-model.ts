import type { Content, Member, SchemaNode, Value } from "./definition.ts";

import { contentOf, definitionsIn } from "./definition.ts";

type ProtocolSchema = { $defs: Partial<Record<string, SchemaNode>> };

/** A definition of the session model, ready to be written. */
type Definition = { name: string; description: string | undefined; content: Content };

/** The definitions that the host gives to a plugin. They become schemas, because what crosses is decoded. */
const received = ["Comparison", "ConfigurationOptionValue", "Plan", "PromptContent", "QuestionAnswer"];

/** The definitions that a plugin gives to the host, besides the updates of a session. They become types. */
const given = [
	"AgentModel",
	"ChangeMarks",
	"ChangedRepository",
	"ConfigurationOptionChoice",
	"PermissionRequest",
	"ProjectRepositories",
	"Question",
	"StopReason",
	"WorktreeCheck",
];

/** The kinds of a union and the members of a record that the host or the SDK makes, so a plugin does not give them. */
const leftOut: Partial<Record<string, string[]>> = {
	ContentBlock: ["image"],
	MessageUpdate: ["senders"],
	PermissionRequest: ["answeredBy", "selectedOption", "status"],
	ProjectRepository: ["worktreesFolder"],
	Question: ["answer", "answeredBy", "status"],
	RepositoryWorktree: ["sessions"],
	SessionDetailsUpdate: [
		"error",
		"queuePaused",
		"settlesAfterTurn",
		"state",
		"waitingForPerson",
		"wokenTooOften",
		"worktrees",
	],
	Update: [
		"session/permissionRequest",
		"session/question",
		"session/queue",
		"session/queuedPrompt",
		"session/snapshot",
		"session/turn",
	],
};

const header = `// Generated from the JSON Schema of the host protocol by \`devenv tasks run plugins:generate\`. Do not edit it.
//
// These are the types of the session model as a plugin meets them. A value that the plugin receives can be of a kind that
// a later host adds, and a value that it gives cannot (D-0071).

import { Schema } from "effect";

import { openEnumeration, openUnion } from "../open-union.ts";
`;

/** The module with the types of the session model that a plugin uses, made from the JSON Schema of the host protocol. */
export function sessionModel(schema: ProtocolSchema): string {
	const variants = readUpdates(schema);
	const definitions = new Map<string, Definition>();

	for (const name of received) collect(schema, name, definitions);

	const schemas = [...definitions.values()];

	for (const name of [...given, ...variants.map(({ definition }) => definition)]) collect(schema, name, definitions);

	const types = [...definitions.values()]
		.slice(schemas.length)
		.toSorted((one, other) => (one.name < other.name ? -1 : 1));

	const update: Definition = {
		name: "SessionUpdate",
		description:
			"What a driver publishes about its session. The member `kind` says what the update is, and the SDK adds the session.",
		content: { kind: "union", discriminator: "kind", variants },
	};

	return [header, ...schemas.map(writeSchema), ...types.map(writeType), writeType(update)].join("\n");
}

/** The kinds of update that a driver publishes. */
function readUpdates(schema: ProtocolSchema) {
	const { content } = read(schema, "Update");

	if (content.kind !== "union") throw new Error("Update: expected a union");

	return content.variants.filter(({ value }) => value.startsWith("session/"));
}

/** Adds the definition `name` after all that it names, because a constant cannot name a later one. */
function collect(schema: ProtocolSchema, name: string, definitions: Map<string, Definition>): void {
	if (definitions.has(name)) return;

	const definition = read(schema, name);

	for (const dependency of definitionsIn(definition.content)) collect(schema, dependency, definitions);

	definitions.set(name, definition);
}

/** Reads a definition without what is left out, and without the session, which every update has and the SDK knows. */
function read(schema: ProtocolSchema, name: string): Definition {
	const node = schema.$defs[name];

	if (node === undefined) throw new Error(`the schema of Host has no ${name}`);

	const names = leftOut[name] ?? [];
	const content = contentOf(node, name);

	if (content.kind === "union") content.variants = content.variants.filter(({ value }) => !names.includes(value));

	if (content.kind === "record")
		content.members = content.members.filter((member) => member.name !== "session" && !names.includes(member.name));

	return { name, description: node.description, content };
}

function writeType({ name, description, content }: Definition): string {
	return `${comment(description, "")}export type ${name} =${typeOf(content, "")};\n`;
}

/** The type of `content`, with the space or the line feed that comes before it. */
function typeOf(content: Content, indentation: string): string {
	switch (content.kind) {
		case "reference":
			return ` ${content.definition}`;
		case "primitive":
			return ` ${content.type}`;
		case "list":
			return ` ReadonlyArray<${typeOf(content.items, indentation).trimStart()}>`;
		case "record":
			return ` ${block(content.members, indentation, (member, inner) => {
				return `readonly ${member.name}${member.optional ? "?" : ""}:${typeOf(member.content, inner)};`;
			})}`;
		case "enumeration":
			return alternatives(content.values, indentation, ({ value }) => JSON.stringify(value));
		case "union":
			return alternatives(content.variants, indentation, ({ value, definition }) => {
				return `({ readonly ${content.discriminator}: ${JSON.stringify(value)} } & ${definition})`;
			});
	}
}

function writeSchema({ name, description, content }: Definition): string {
	return `${comment(description, "")}export const ${name} = ${schemaOf(content, "")};

export type ${name} = typeof ${name}.Type;
`;
}

function schemaOf(content: Content, indentation: string): string {
	switch (content.kind) {
		case "reference":
			return content.definition;
		case "primitive":
			return `Schema.${content.type.charAt(0).toUpperCase()}${content.type.slice(1)}`;
		case "list":
			return `Schema.Array(${schemaOf(content.items, indentation)})`;
		case "record":
			return `Schema.Struct(${block(content.members, indentation, writeMemberSchema)})`;
		case "enumeration":
			return `openEnumeration([${content.values.map(({ value }) => JSON.stringify(value)).join(", ")}])`;
		case "union": {
			const inner = `${indentation}\t`;

			const kinds = content.variants.map(({ value, description, definition }) => {
				return `${comment(description, inner)}${inner}${value}: ${definition}.fields,\n`;
			});

			return `openUnion(${JSON.stringify(content.discriminator)}, {\n${kinds.join("")}${indentation}})`;
		}
	}
}

function writeMemberSchema(member: Member, indentation: string): string {
	const value = schemaOf(member.content, indentation);
	const nullable = member.nullable ? `Schema.NullOr(${value})` : value;

	return `${member.name}: ${member.optional ? `Schema.optionalKey(${nullable})` : nullable},`;
}

function block(members: Member[], indentation: string, write: (member: Member, indentation: string) => string): string {
	if (members.length === 0) return "{}";

	const inner = `${indentation}\t`;
	const lines = members.map((member) => `${comment(member.description, inner)}${inner}${write(member, inner)}\n`);

	return `{\n${lines.join("")}${indentation}}`;
}

function alternatives<Alternative extends Value>(
	values: Alternative[],
	indentation: string,
	write: (value: Alternative) => string,
): string {
	const inner = `${indentation}\t`;

	return values.map((value) => `\n${comment(value.description, inner)}${inner}| ${write(value)}`).join("");
}

function comment(description: string | undefined, indentation: string): string {
	if (description === undefined) return "";

	const lines = description.split("\n");

	if (lines.length === 1) return `${indentation}/** ${description} */\n`;

	return `${indentation}/**\n${lines.map((line) => `${indentation} * ${line}`.trimEnd()).join("\n")}\n${indentation} */\n`;
}
