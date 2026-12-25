import { identity, Option, Predicate, Record, Schema, SchemaTransformation } from "effect";

/** A member that an agent leaves out, or writes as null, when it has nothing to say. */
export function maybe<Value extends Schema.Constraint>(value: Value) {
	return Schema.optionalKey(Schema.NullOr(value));
}

/** A value that a schema decoded already, so nothing checks it again. */
const decoded = <Value>() => Schema.declare((_value): _value is Value => true);

/** A member that counts as missing when it does not fit, for what an agent does not promise, such as the input of a tool. */
export function whenFits<Value extends Schema.ConstraintDecoder<unknown>>(value: Value) {
	return Schema.optionalKey(Schema.Unknown).pipe(
		Schema.decodeTo(
			Schema.optionalKey(decoded<Value["Type"]>()),
			SchemaTransformation.transformOptional<Value["Type"], unknown>({
				decode: Option.flatMap(Schema.decodeUnknownOption(value)),
				encode: identity,
			}),
		),
	);
}

/** A list without the items that do not fit. */
export function itemsThatFit<Item extends Schema.ConstraintDecoder<unknown>>(item: Item) {
	const read = Schema.decodeUnknownOption(item);

	return Schema.Array(Schema.Unknown).pipe(
		Schema.decodeTo(
			decoded<ReadonlyArray<Item["Type"]>>(),
			SchemaTransformation.transform<ReadonlyArray<Item["Type"]>, ReadonlyArray<unknown>>({
				decode: (items) => items.flatMap((value) => Option.toArray(read(value))),
				encode: identity,
			}),
		),
	);
}

/** The members of a value that are texts. It has none when it is no record. */
export function textsOf(value: unknown): Readonly<Partial<Record<string, string>>> {
	return Predicate.isObject(value) ? Record.filter(value, Predicate.isString) : {};
}
