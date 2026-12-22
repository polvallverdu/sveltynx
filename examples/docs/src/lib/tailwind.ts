/**
 * Tailwind 3 in the browser, for the playground: an app's build makes CSS only for the classes it
 * finds, and code that is typed here was not there for the build. It is Tailwind's own code with an
 * app's config, so a class does what it does in an app. Loaded only by the playground.
 */
import lynx from "@lynx-js/tailwind-preset";
import postcss from "postcss";
import type { Config } from "tailwindcss";
import features from "tailwindcss/lib/processTailwindFeatures";
import resolveConfig from "tailwindcss/resolveConfig";
import { themeOf } from "../../tailwind.theme.js";
import theme from "../theme.json";

const config = resolveConfig({
	content: [],
	presets: [lynx],
	theme: themeOf(theme),
} as unknown as Config);

/**
 * The components too: the CSS for the typed code comes after the build's, and in one list the
 * classes of both have the order they would have in an app.
 */
const components = import.meta.glob<string>("./components/ui/*.svelte", {
	query: "?raw",
	import: "default",
	eager: true,
});

export async function tailwind(source: string): Promise<string> {
	const content = [source, ...Object.values(components)].map((content) => ({
		content,
		extension: "svelte",
	}));
	const run = features.default(
		({ createContext }) =>
			() =>
				createContext(config, content),
	);
	const root = postcss.parse("@tailwind base;@tailwind components;@tailwind utilities;");
	await run(root, { opts: {}, messages: [], warn() {} });
	return root.toString();
}
