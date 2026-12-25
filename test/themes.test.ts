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
const TEXTS = ["foreground", "card-foreground", "muted-foreground", "tertiary", "primary", "positive", "negative"];

// The views draw attention only as the dot of a session that waits, and never as text.
const MARKS = ["attention"];

/** How much of `foreground` a list lays over `card` to mark the row that Return chooses. */
const MARKED_ROW = 0.14;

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
	const channelAt = (start: number) => {
		const channel = Number.parseInt(color.slice(start, start + 2), 16) / 255;

		return channel <= 0.040_45 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
	};

	return 0.2126 * channelAt(1) + 0.7152 * channelAt(3) + 0.0722 * channelAt(5);
}

function contrast(first: string, second: string): number {
	const luminances = [luminance(first), luminance(second)];

	return (Math.max(...luminances) + 0.05) / (Math.min(...luminances) + 0.05);
}

/** The opaque color that `part` of `color` gives over `surface`. */
function over(color: string, part: number, surface: string): string {
	const channels = [1, 3, 5].map((start) => {
		const [front, back] = [color, surface].map((side) => Number.parseInt(side.slice(start, start + 2), 16)) as [
			number,
			number,
		];

		return Math.round(front * part + back * (1 - part))
			.toString(16)
			.padStart(2, "0");
	});

	return `#${channels.join("")}`;
}

/** The color of a token. The schema requires every token, so a missing one is a mistake of a test. */
function colorOf(theme: Theme, token: string): string {
	const color = theme.colors[token];

	if (color === undefined) throw new Error(`${theme.name} has no color ${token}`);

	return color;
}

test("finds the themes of the default theme plugin", async () => {
	const files = await themeFiles();

	expect(files).toContain("plugins/jade-themes/themes/jade-dark.json");
	expect(files).toContain("plugins/jade-themes/themes/jade-light.json");
});

test("the default theme plugin lists every file in its folder, each with a name of its own", async () => {
	const folder = "plugins/jade-themes/themes/";
	const listed = (await themeFiles()).filter((file) => file.startsWith(folder));
	const present = [...new Bun.Glob(`${folder}*.json`).scanSync(root.pathname)];
	const names = await Promise.all(
		listed.map(async (file) => ((await Bun.file(new URL(file, root)).json()) as Theme).name),
	);

	expect(listed.toSorted()).toEqual(present.toSorted());
	expect(new Set(names).size).toBe(names.length);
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
		const theme = (await Bun.file(new URL(file, root)).json()) as Theme;
		const pairs = [
			...TEXTS.flatMap((text) => SURFACES.map((surface) => ({ color: text, surface, minimum: MINIMUM_TEXT_CONTRAST }))),
			...MARKS.flatMap((mark) => SURFACES.map((surface) => ({ color: mark, surface, minimum: MINIMUM_MARK_CONTRAST }))),
			{ color: "primary-foreground", surface: "primary", minimum: MINIMUM_TEXT_CONTRAST },
		];

		for (const { color, surface, minimum } of pairs) {
			const ratio = contrast(colorOf(theme, color), colorOf(theme, surface));

			if (ratio < minimum) failures.push(`${theme.name}: ${color} on ${surface} is ${ratio.toFixed(2)} to 1`);
		}
	}

	expect(failures).toEqual([]);
});

test("the second text of a marked row can be read in every theme", async () => {
	const failures: string[] = [];

	for (const file of await themeFiles()) {
		const theme = (await Bun.file(new URL(file, root)).json()) as Theme;
		const row = over(colorOf(theme, "foreground"), MARKED_ROW, colorOf(theme, "card"));
		const ratio = contrast(colorOf(theme, "muted-foreground"), row);

		if (ratio < MINIMUM_TEXT_CONTRAST) failures.push(`${theme.name}: ${ratio.toFixed(2)} to 1`);
	}

	expect(failures).toEqual([]);
});
