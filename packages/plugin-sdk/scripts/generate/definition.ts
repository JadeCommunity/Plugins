/** A node of the JSON Schema of the host protocol, with the keywords that the session model uses. */
export type SchemaNode = {
	$ref?: string;
	additionalProperties?: SchemaNode;
	allOf?: SchemaNode[];
	anyOf?: SchemaNode[];
	const?: string;
	description?: string;
	enum?: string[];
	items?: SchemaNode;
	not?: SchemaNode;
	oneOf?: SchemaNode[];
	properties?: Record<string, SchemaNode>;
	required?: string[];
	type?: string | string[];
};

/** A member of a record. */
export type Member = {
	name: string;
	description: string | undefined;
	optional: boolean;
	nullable: boolean;
	content: Content;
};

/** One of the values of an enumeration. */
export type Value = { value: string; description: string | undefined };

/** One kind of a union: the value of the member that names it, and the definition with its other members. */
export type Variant = Value & { definition: string };

/** What a definition of the schema holds, without the many ways in which JSON Schema can say it. */
export type Content =
	| { kind: "reference"; definition: string }
	| { kind: "primitive"; type: Primitive }
	| { kind: "list"; items: Content }
	| { kind: "record"; members: Member[] }
	| { kind: "enumeration"; values: Value[] }
	| { kind: "union"; discriminator: string; variants: Variant[] };

type Primitive = "boolean" | "number" | "string";

const definitionPrefix = "#/$defs/";

const primitives: Partial<Record<string, Primitive>> = {
	boolean: "boolean",
	integer: "number",
	number: "number",
	string: "string",
};

/** Reads a node. It throws for one that it does not understand, so that no change of Host passes unseen. */
export function contentOf(node: SchemaNode, path: string): Content {
	if (node.$ref !== undefined) return { kind: "reference", definition: definitionName(node.$ref) };

	if (node.oneOf !== undefined) return unionOf(node.oneOf, path);

	if (node.anyOf !== undefined) return enumerationOf(node.anyOf, path);

	if (node.type === "array" && node.items !== undefined)
		return { kind: "list", items: contentOf(node.items, `${path}[]`) };

	if (node.type === "object" && node.additionalProperties === undefined)
		return { kind: "record", members: membersOf(node, path) };

	const type = primitives[String(node.type)];

	if (type === undefined)
		throw new Error(`${path}: a schema that this generator does not know: ${JSON.stringify(node)}`);

	return { kind: "primitive", type };
}

/** The definitions that `content` names. */
export function definitionsIn(content: Content): string[] {
	switch (content.kind) {
		case "reference":
			return [content.definition];
		case "list":
			return definitionsIn(content.items);
		case "record":
			return content.members.flatMap((member) => definitionsIn(member.content));
		case "union":
			return content.variants.map((variant) => variant.definition);
		default:
			return [];
	}
}

function definitionName(reference: string): string {
	return reference.slice(definitionPrefix.length);
}

/** Whether a node stands for the values that a later version of the protocol adds (D-0071). */
function isLaterValue(node: SchemaNode): boolean {
	return node.not !== undefined || Object.values(node.properties ?? {}).some((property) => property.not !== undefined);
}

function enumerationOf(nodes: SchemaNode[], path: string): Content {
	const values = nodes.flatMap((node): Value[] => {
		if (isLaterValue(node)) return [];

		if (node.const === undefined) throw new Error(`${path}: a value that is no constant: ${JSON.stringify(node)}`);

		return [{ value: node.const, description: node.description }];
	});

	return { kind: "enumeration", values };
}

/** A union whose nodes are a definition and the constant that names it, as serde writes an enum with a tag. */
function unionOf(nodes: SchemaNode[], path: string): Content {
	const discriminators = new Set<string>();

	const variants = nodes.flatMap((node): Variant[] => {
		if (isLaterValue(node)) return [];

		const [definition, tag] = node.allOf ?? [];
		const [discriminator, constant] = Object.entries(tag?.properties ?? {})[0] ?? [];

		if (definition?.$ref === undefined || discriminator === undefined || constant?.const === undefined)
			throw new Error(`${path}: a kind that is no definition with a tag: ${JSON.stringify(node)}`);

		discriminators.add(discriminator);

		return [{ value: constant.const, description: node.description, definition: definitionName(definition.$ref) }];
	});

	const [discriminator, ...others] = discriminators;

	if (discriminator === undefined || others.length > 0)
		throw new Error(`${path}: a union that no single member tells apart`);

	return { kind: "union", discriminator, variants };
}

function membersOf(node: SchemaNode, path: string): Member[] {
	const required = new Set(node.required);

	return Object.entries(node.properties ?? {}).map(([name, property]) => {
		const { nullable, node: value } = withoutNull(property);

		return {
			name,
			description: property.description,
			optional: !required.has(name),
			nullable,
			content: contentOf(value, `${path}.${name}`),
		};
	});
}

function withoutNull(node: SchemaNode): { nullable: boolean; node: SchemaNode } {
	if (Array.isArray(node.type)) {
		const [type, ...others] = node.type.filter((name) => name !== "null");

		return { nullable: true, node: { ...node, type: others.length === 0 ? type : node.type } };
	}

	const [only, ...others] = node.anyOf?.filter((option) => option.type !== "null") ?? [];

	if (only === undefined || others.length > 0) return { nullable: false, node };

	return { nullable: true, node: only };
}
