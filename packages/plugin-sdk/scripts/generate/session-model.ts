import type { Content, Member, SchemaNode, Value } from "./definition.ts";

import { contentOf, definitionsIn } from "./definition.ts";

type ProtocolSchema = { $defs: Partial<Record<string, SchemaNode>> };

/** A definition of the session model, ready to be written. */
type Definition = { name: string; description: string | undefined; content: Content };

type Definitions = Map<string, Definition>;

/** The definitions that the host gives to a plugin. They become schemas, because what crosses is decoded. */
const received = ["ConfigurationOptionValue", "Plan", "PromptContent", "QuestionAnswer"];

/** The definitions that a plugin gives to the host, besides the updates of a session. They become types. */
const given = ["AgentModel", "ConfigurationOptionChoice", "PermissionRequest", "Question", "StopReason"];

/** The kinds of a union that the host makes, so a plugin does not give them. */
const kindsOfTheHost: Partial<Record<string, string[]>> = {
	ContentBlock: ["image"],
	Update: ["session/permissionRequest", "session/question", "session/snapshot", "session/turn"],
};

/** The members that the host or the SDK fills in, so the author of a plugin does not see them. */
const filledIn: Partial<Record<string, string[]>> = {
	PermissionRequest: ["answeredBy", "selectedOption", "status"],
	Question: ["answer", "answeredBy", "status"],
	SessionDetailsUpdate: ["error", "settlesAfterTurn", "state", "waitingForPerson"],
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
	const updates = readUpdates(schema);
	const definitions: Definitions = new Map();

	for (const name of [...received, ...given, ...updates.map((update) => update.definition)])
		collect(schema, name, definitions);

	const schemas = new Set<string>();

	for (const name of received) addAfterDependencies(name, definitions, schemas);

	const types = [...definitions.keys()].filter((name) => !schemas.has(name)).toSorted();

	const update: Definition = {
		name: "SessionUpdate",
		description:
			"What a driver publishes about its session. The member `kind` says what the update is, and the SDK adds the session.",
		content: { kind: "union", discriminator: "kind", variants: updates },
	};

	return [
		header,
		...[...schemas].map((name) => writeSchema(find(definitions, name))),
		...types.map((name) => writeType(find(definitions, name))),
		writeType(update),
	].join("\n");
}

/** The kinds of update that a driver publishes. */
function readUpdates(schema: ProtocolSchema) {
	const { content } = read(schema, "Update");

	if (content.kind !== "union") throw new Error("Update: expected a union");

	return content.variants.filter(({ value }) => value.startsWith("session/"));
}

function read(schema: ProtocolSchema, name: string): Definition {
	const node = schema.$defs[name];

	if (node === undefined) throw new Error(`the schema of Host has no ${name}`);

	return { name, description: node.description, content: withoutKindsOfTheHost(name, contentOf(node, name)) };
}

function withoutKindsOfTheHost(name: string, content: Content): Content {
	const kinds = kindsOfTheHost[name];

	if (content.kind !== "union" || kinds === undefined) return content;

	return { ...content, variants: content.variants.filter(({ value }) => !kinds.includes(value)) };
}

/** Adds the definition `name` and all that it names. */
function collect(schema: ProtocolSchema, name: string, definitions: Definitions): void {
	if (definitions.has(name)) return;

	const definition = read(schema, name);
	const content = withoutFilledIn(definition.content, filledIn[name] ?? []);

	definitions.set(name, { ...definition, content });

	for (const dependency of definitionsIn(content)) collect(schema, dependency, definitions);
}

/** Leaves out the members `names`, and the session, which every update has and the SDK knows. */
function withoutFilledIn(content: Content, names: string[]): Content {
	if (content.kind !== "record") return content;

	return { kind: "record", members: content.members.filter(({ name }) => name !== "session" && !names.includes(name)) };
}

/** Adds `name` after all that it names, because a constant cannot name a later one. */
function addAfterDependencies(name: string, definitions: Definitions, names: Set<string>): void {
	if (names.has(name)) return;

	for (const dependency of definitionsIn(find(definitions, name).content))
		addAfterDependencies(dependency, definitions, names);

	names.add(name);
}

function find(definitions: Definitions, name: string): Definition {
	const found = definitions.get(name);

	if (found === undefined) throw new Error(`no definition of ${name} was collected`);

	return found;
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
