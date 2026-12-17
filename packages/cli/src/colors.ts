import fs from "node:fs";
import path from "node:path";

/** The variables of `src/app.css` that the phone's own dialogs use. */
const NAMES = [
	"primary",
	"primary-foreground",
	"card",
	"foreground",
	"secondary",
	"muted-foreground",
	"border",
	"destructive",
];

export type Colors = Record<"light" | "dark", Record<string, string>>;

/**
 * The app's main colors, from `:root` or `.light` and from `.dark` in `src/app.css`. The phone's own
 * dialogs are not drawn by Lynx, so no style reaches them. Only colors such as `#c2410c` are read,
 * and for others the dialogs keep their own.
 */
export function readColors(root: string): Colors {
	const colors: Colors = { light: {}, dark: {} };
	const file = path.join(root, "src/app.css");
	if (!fs.existsSync(file)) return colors;
	const css = fs.readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
	for (const [, selectors = "", rules = ""] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
		const of = (name: string) => selectors.split(",").some((one) => one.trim().endsWith(name));
		for (const [, name, color] of rules.matchAll(
			/--([\w-]+)\s*:\s*(#[\da-f]{3}|#[\da-f]{6})\s*(?:;|$)/gi,
		)) {
			if (!name || !color || !NAMES.includes(name)) continue;
			const long = color.length === 4 ? color.replace(/[^#]/g, "$&$&") : color;
			if (of(":root") || of(".light")) colors.light[name] = long;
			if (of(".dark")) colors.dark[name] = long;
		}
	}
	// What only `:root` has is for both.
	colors.dark = { ...colors.light, ...colors.dark };
	return colors;
}
