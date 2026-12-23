import { expect, test } from "bun:test";

import Ajv from "ajv/dist/2020";

import schema from "../schemas/theme.schema.json";

type Manifest = { identifier: string; themes?: string[] };

type Theme = { name: string; kind: "dark" | "light"; colors: Record<string, string> };

/** The smallest contrast of text on its surface, from D-0092. */
const MINIMUM_TEXT_CONTRAST = 4.5;

/** The smallest contrast of a mark that is not text, such as a dot, on its surface (WCAG 1.4.11). */
const MINIMUM_MARK_CONTRAST = 3;

const SURFACES = ["sidebar", "background", "card", "muted"];
const TEXTS = [
	"foreground",
	"card-foreground",
	"muted-foreground",
	"tertiary",
	"primary",
	"positive",
	"negative",
];

// The views draw attention only as the dot of a session that waits, and never as text.
const MARKS = ["attention"];

const root = new URL("../", import.meta.url);
const validate = new Ajv({ allErrors: true }).compile(schema);

/** Every theme file that a plugin of this repository lists in its plugin.toml, as a path from the root. */
async function themeFiles(): Promise<string[]> {
	const files: string[] = [];

	for await (const manifestPath of new Bun.Glob("plugins/*/plugin.toml").scan(root.pathname)) {
		const manifest = Bun.TOML.parse(await Bun.file(new URL(manifestPath, root)).text()) as Manifest;
		const folder = manifestPath.slice(0, -"plugin.toml".length);

		for (const theme of manifest.themes ?? []) files.push(`${folder}${theme}`);
	}

	return files;
}

/** The relative luminance of WCAG 2.2 for an opaque #rrggbb color. */
function luminance(color: string): number {
	const [red, green, blue] = [1, 3, 5].map((start) => {
		const channel = Number.parseInt(color.slice(start, start + 2), 16) / 255;

		return channel <= 0.040_45 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
	});

	return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function contrast(first: string, second: string): number {
	const [darker, lighter] = [luminance(first), luminance(second)].sort((one, other) => one - other);

	return (lighter + 0.05) / (darker + 0.05);
}

test("finds the themes of the default theme plugin", async () => {
	const files = await themeFiles();

	expect(files).toContain("plugins/jade-themes/themes/jade-dark.json");
	expect(files).toContain("plugins/jade-themes/themes/jade-light.json");
});

test("every theme holds the contract of schemas/theme.schema.json", async () => {
	for (const file of await themeFiles()) {
		const data: unknown = await Bun.file(new URL(file, root)).json();

		validate(data);
		expect({ file, errors: validate.errors ?? [] }).toEqual({ file, errors: [] });
	}
});

test("the hairlines of every theme are apart from every surface", async () => {
	for (const file of await themeFiles()) {
		const { colors } = (await Bun.file(new URL(file, root)).json()) as Theme;

		expect(SURFACES.filter((surface) => colors[surface] === colors.border)).toEqual([]);
	}
});

test(`text reaches ${MINIMUM_TEXT_CONTRAST} to 1 and marks ${MINIMUM_MARK_CONTRAST} to 1 on every surface of every theme`, async () => {
	const failures: string[] = [];

	for (const file of await themeFiles()) {
		const { name, colors } = (await Bun.file(new URL(file, root)).json()) as Theme;
		const pairs = [
			...TEXTS.flatMap((text) => SURFACES.map((surface) => ({ color: text, surface, minimum: MINIMUM_TEXT_CONTRAST }))),
			...MARKS.flatMap((mark) => SURFACES.map((surface) => ({ color: mark, surface, minimum: MINIMUM_MARK_CONTRAST }))),
			{ color: "primary-foreground", surface: "primary", minimum: MINIMUM_TEXT_CONTRAST },
		];

		for (const { color, surface, minimum } of pairs) {
			const ratio = contrast(colors[color], colors[surface]);

			if (ratio < minimum) failures.push(`${name}: ${color} on ${surface} is ${ratio.toFixed(2)} to 1`);
		}
	}

	expect(failures).toEqual([]);
});
