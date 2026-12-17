import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PRESETS = fileURLToPath(new URL("../themes", import.meta.url));
const START = "/* sveltynx:theme start. `sveltynx theme` writes this from src/theme.json */";
const END = "/* sveltynx:theme end */";

export interface Theme {
	name?: string;
	/** The radius of buttons and fields, in pixels. The others are made from it. */
	radius: number;
	light: Record<string, string>;
	dark: Record<string, string>;
}

/** What the components use. A theme without one of them leaves a component without a color. */
export const REQUIRED = [
	"background",
	"foreground",
	"card",
	"card-foreground",
	"primary",
	"primary-foreground",
	"secondary",
	"secondary-foreground",
	"muted",
	"muted-foreground",
	"accent",
	"accent-foreground",
	"destructive",
	"destructive-foreground",
	"destructive-subtle",
	"border",
	"input",
	"ring",
	"glass",
];

export const presets = (): string[] =>
	fs
		.readdirSync(PRESETS)
		.filter((file) => file.endsWith(".json"))
		.map((file) => file.slice(0, -".json".length));

export function readPreset(name: string): Theme {
	const file = path.join(PRESETS, `${name}.json`);
	if (!fs.existsSync(file)) {
		throw new Error(`There is no theme "${name}". There are: ${presets().join(", ")}`);
	}
	return JSON.parse(fs.readFileSync(file, "utf8")) as Theme;
}

/** The radii that the classes `rounded-sm` to `rounded-3xl` have. */
export const radii = (radius: number): Record<string, number> => ({
	xs: Math.round(radius / 2),
	sm: radius - 4,
	md: radius - 2,
	lg: radius,
	xl: radius + 4,
	"2xl": radius + 8,
	"3xl": radius + 12,
});

const lines = (values: Record<string, string>) =>
	Object.entries(values).map(([name, value]) => `\t--${name}: ${value};`);

/** The variables for light and dark, and the few that point at them. */
export function themeCss(theme: Theme): string {
	const sizes = Object.entries(radii(theme.radius)).map(
		([name, px]) => `\t--radius-${name}: ${px}px;`,
	);
	const screen = [
		"\t--screen-background: var(--background);",
		"\t--screen-color: var(--foreground);",
		"\t--tab-active-color: var(--primary);",
	];
	return [
		START,
		":root,\n.light {",
		...lines(theme.light),
		...sizes,
		...screen,
		"}",
		"",
		".dark {",
		...lines(theme.dark),
		...screen,
		"}",
		END,
	].join("\n");
}

/** Problems that would leave a component without a color. */
export function themeProblems(theme: Theme): string[] {
	const problems: string[] = [];
	if (typeof theme.radius !== "number") problems.push('"radius" is not a number');
	for (const scheme of ["light", "dark"] as const) {
		for (const name of REQUIRED) {
			if (!(name in (theme[scheme] ?? {}))) problems.push(`${scheme} has no "${name}"`);
		}
	}
	for (const name of Object.keys(theme.light ?? {})) {
		if (!(name in (theme.dark ?? {}))) problems.push(`dark has no "${name}", and light has`);
	}
	for (const name of Object.keys(theme.dark ?? {})) {
		if (!(name in (theme.light ?? {}))) problems.push(`light has no "${name}", and dark has`);
	}
	for (const scheme of ["light", "dark"] as const) {
		for (const [name, value] of Object.entries(theme[scheme] ?? {})) {
			// Lynx reads these. `oklch()` and `hsl(var(--x) / 0.5)` come out as no color at all.
			if (!/^(#[0-9a-f]{3,8}|rgba?\([\d\s.,]+\))$/i.test(value)) {
				problems.push(`${scheme} "${name}" is "${value}". Use #rrggbb or rgba(r, g, b, a)`);
			}
		}
	}
	return problems;
}

/** Puts the theme's CSS in `app.css`, between marks. The first time it takes the old variables out. */
export function applyTheme(css: string, theme: Theme): string {
	const block = themeCss(theme);
	if (css.includes(START)) {
		return css.replace(new RegExp(`${quote(START)}[\\s\\S]*?${quote(END)}`), block);
	}
	// A file from before the marks has the variables in `:root` and `.dark` rules.
	const stripped = css
		.replace(/(?::root,\s*)?\.light\s*\{[^}]*\}\s*/, "")
		.replace(/\.dark\s*\{[^}]*\}\s*/, "");
	const at = stripped.lastIndexOf("@tailwind");
	if (at === -1) return `${block}\n\n${stripped}`;
	const end = stripped.indexOf("\n", at);
	return `${stripped.slice(0, end + 1)}\n${block}\n${stripped.slice(end + 1).replace(/^\s+/, "\n")}`;
}

const quote = (text: string) => text.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");

const TAILWIND = `import fs from "node:fs";
import lynx from "@lynx-js/tailwind-preset";

/** The colors and radii are in \`src/theme.json\`. \`sveltynx theme\` writes them to \`src/app.css\`. */
const theme = JSON.parse(fs.readFileSync(new URL("./src/theme.json", import.meta.url), "utf8"));
const radii = ["xs", "sm", "md", "lg", "xl", "2xl", "3xl"];

/** @type {import("tailwindcss").Config} */
export default {
	content: ["./src/**/*.{svelte,js,ts}"],
	presets: [lynx],
	theme: {
		extend: {
			colors: Object.fromEntries(Object.keys(theme.light).map((name) => [name, \`var(--\${name})\`])),
			borderRadius: {
				DEFAULT: "var(--radius-xs)",
				...Object.fromEntries(radii.slice(1).map((name) => [name, \`var(--radius-\${name})\`])),
			},
		},
	},
};
`;

/** Makes `src/theme.json`, and brings `app.css` and `tailwind.config.js` in line with it. */
export function writeTheme(root: string, theme: Theme): string[] {
	const done: string[] = [];
	const json = path.join(root, "src/theme.json");
	fs.mkdirSync(path.dirname(json), { recursive: true });
	fs.writeFileSync(json, `${JSON.stringify(theme, null, 2)}\n`);
	done.push("src/theme.json");
	const cssFile = path.join(root, "src/app.css");
	const css = fs.existsSync(cssFile)
		? fs.readFileSync(cssFile, "utf8")
		: "@tailwind base;\n@tailwind components;\n@tailwind utilities;\n";
	fs.writeFileSync(cssFile, `${applyTheme(css, theme).trimEnd()}\n`);
	done.push("src/app.css");
	const config = path.join(root, "tailwind.config.js");
	if (!fs.existsSync(config) || !fs.readFileSync(config, "utf8").includes("theme.json")) {
		fs.writeFileSync(config, TAILWIND);
		done.push("tailwind.config.js");
	}
	return done;
}

/** What is wrong with the theme of the app in `root`, if there is one. */
export function checkTheme(root: string): string[] {
	const json = path.join(root, "src/theme.json");
	if (!fs.existsSync(json))
		return ["There is no src/theme.json. Make it with: sveltynx theme zinc"];
	const theme = JSON.parse(fs.readFileSync(json, "utf8")) as Theme;
	const problems = themeProblems(theme);
	const css = path.join(root, "src/app.css");
	if (!fs.existsSync(css) || !fs.readFileSync(css, "utf8").includes(themeCss(theme))) {
		problems.push("src/app.css is not what src/theme.json makes. Run: sveltynx theme");
	}
	const config = path.join(root, "tailwind.config.js");
	if (!fs.existsSync(config) || !fs.readFileSync(config, "utf8").includes("theme.json")) {
		problems.push("tailwind.config.js does not read src/theme.json. Run: sveltynx theme");
	}
	return problems;
}
