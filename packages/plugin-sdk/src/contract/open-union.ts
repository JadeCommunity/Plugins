import type { Brand } from "effect";

import { Schema, SchemaTransformation } from "effect";

/** A text that this version of the plugin does not know, which a later version of the other side added. */
export type Unrecognized = string & Brand.Brand<"Unrecognized">;

const unrecognizedText = Schema.String.pipe(Schema.brand("Unrecognized"));

/**
 * One of `values`, or a text that a later version adds.
 *
 * The other text keeps its value and has the type `Unrecognized`, so a misspelled value does not compile while a value
 * that came from the host can go back to it.
 */
export function openEnumeration<const Values extends ReadonlyArray<string>>(values: Values) {
	return Schema.Union([Schema.Literals(values), unrecognizedText]);
}

/** The members of a record. Their schemas decode without a service. */
type Members = Record<string, Schema.Constraint & { readonly DecodingServices: never }>;

/** The kinds of an open union: the members of each one, besides the member that names the kind. */
type Kinds = Record<string, Members>;

type Flat<Members> = { [Name in keyof Members]: Members[Name] };

type OpenUnionValue<Discriminator extends string, Known extends Kinds> =
	| {
			[Kind in keyof Known & string]: Flat<Record<Discriminator, Kind> & Schema.Struct.Type<Known[Kind]>>;
	  }[keyof Known & string]
	| Record<Discriminator, "unrecognized">;

/** A union that decodes records of kinds that it does not know. See {@link openUnion}. */
export type OpenUnion<Discriminator extends string, Known extends Kinds> = Schema.Decoder<
	Readonly<OpenUnionValue<Discriminator, Known>>
>;

/**
 * A union of records that the member `discriminator` tells apart, such as `type`.
 *
 * A record of a kind that is not in `kinds` decodes to `{ [discriminator]: "unrecognized" }` and never fails, whatever it
 * holds, so an agent or a host that adds a kind does not break the plugin. A record of a known kind whose members do not
 * fit fails, because that is a change that the author of the plugin needs to know.
 *
 * @example
 * const Event = openUnion("type", {
 * 	text: { delta: Schema.String },
 * 	end: {},
 * });
 */
export function openUnion<const Discriminator extends string, const Known extends Kinds>(
	discriminator: Discriminator,
	kinds: Known,
): OpenUnion<Discriminator, Known>;

export function openUnion(discriminator: string, kinds: Kinds) {
	const known = Object.entries(kinds).map(([kind, members]) => {
		return Schema.Struct({ ...members, [discriminator]: Schema.Literal(kind) });
	});

	// The error of a known kind then names it, beside the member that does not fit.
	const otherKind = Schema.String.check(
		Schema.makeFilter((kind) => !Object.hasOwn(kinds, kind) || `the members of the kind ${kind} do not fit`),
	);

	const unrecognized = Schema.Struct({ [discriminator]: otherKind }).pipe(
		Schema.decodeTo(
			Schema.Struct({ [discriminator]: Schema.Literal("unrecognized") }),
			SchemaTransformation.transform({
				decode: () => ({ [discriminator]: "unrecognized" as const }),
				encode: () => ({ [discriminator]: "unrecognized" }),
			}),
		),
	);

	return Schema.Union([...known, unrecognized]);
}
