/**
 * The parts of a theme that need no files: the CSS it makes and its problems. The website's theme
 * editor uses them too, in the browser.
 */
export const START = "/* sveltynx:theme start. `sveltynx theme` writes this from src/theme.json */";
export const END = "/* sveltynx:theme end */";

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
