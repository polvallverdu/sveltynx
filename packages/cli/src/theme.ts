import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { applyTheme, type Theme, themeCss, themeProblems } from "./theme-css.js";

export * from "./theme-css.js";

const PRESETS = fileURLToPath(new URL("../themes", import.meta.url));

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

const TAILWIND = `import fs from "node:fs";
import lynx from "@lynx-js/tailwind-preset";
import devices from "sveltynx/tailwind";

/** The colors and radii are in \`src/theme.json\`. \`sveltynx theme\` writes them to \`src/app.css\`. */
const theme = JSON.parse(fs.readFileSync(new URL("./src/theme.json", import.meta.url), "utf8"));
const radii = ["xs", "sm", "md", "lg", "xl", "2xl", "3xl"];

/** @type {import("tailwindcss").Config} */
export default {
	content: ["./src/**/*.{svelte,js,ts}"],
	presets: [lynx],
	// \`tv:\` and \`headset:\`, as \`tv:text-2xl\`.
	plugins: [devices],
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

/**
 * Whether the app is without Tailwind: its `package.json` does not have it, and there is no config of
 * it. Such an app gets the variables, and no Tailwind files.
 */
export function isWithoutTailwind(root: string): boolean {
	const manifest = path.join(root, "package.json");
	if (fs.existsSync(path.join(root, "tailwind.config.js")) || !fs.existsSync(manifest))
		return false;
	const { dependencies, devDependencies } = JSON.parse(fs.readFileSync(manifest, "utf8"));
	return !{ ...dependencies, ...devDependencies }.tailwindcss;
}

/** Makes `src/theme.json`, and brings `app.css` and `tailwind.config.js` in line with it. */
export function writeTheme(root: string, theme: Theme): string[] {
	const done: string[] = [];
	const isPlain = isWithoutTailwind(root);
	const json = path.join(root, "src/theme.json");
	fs.mkdirSync(path.dirname(json), { recursive: true });
	fs.writeFileSync(json, `${JSON.stringify(theme, null, 2)}\n`);
	done.push("src/theme.json");
	const cssFile = path.join(root, "src/app.css");
	const css = fs.existsSync(cssFile)
		? fs.readFileSync(cssFile, "utf8")
		: isPlain
			? ""
			: "@tailwind base;\n@tailwind components;\n@tailwind utilities;\n";
	fs.writeFileSync(cssFile, `${applyTheme(css, theme).trimEnd()}\n`);
	done.push("src/app.css");
	if (isPlain) return done;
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
	if (isWithoutTailwind(root)) return problems;
	if (!fs.existsSync(config) || !fs.readFileSync(config, "utf8").includes("theme.json")) {
		problems.push("tailwind.config.js does not read src/theme.json. Run: sveltynx theme");
	}
	return problems;
}
