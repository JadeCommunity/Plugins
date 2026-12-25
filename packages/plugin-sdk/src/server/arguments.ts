/** An argument of a program with its value, such as `--model haiku`, or none without a value. */
export function argumentOf(name: string, value: string | undefined): string[] {
	return value === undefined ? [] : [name, value];
}
