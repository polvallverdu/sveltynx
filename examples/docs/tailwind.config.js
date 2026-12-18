import fs from "node:fs";
import lynx from "@lynx-js/tailwind-preset";

/** The colors and radii are in `src/theme.json`. `sveltynx theme` writes them to `src/app.css`. */
const theme = JSON.parse(fs.readFileSync(new URL("./src/theme.json", import.meta.url), "utf8"));
const radii = ["xs", "sm", "md", "lg", "xl", "2xl", "3xl"];

/** @type {import("tailwindcss").Config} */
export default {
	// The docs pages too, so code typed into an example finds the classes they mention.
	content: ["./src/**/*.{svelte,js,ts}", "../../website/src/content/**/*.mdx"],
	presets: [lynx],
	theme: {
		extend: {
			colors: Object.fromEntries(Object.keys(theme.light).map((name) => [name, `var(--${name})`])),
			borderRadius: {
				DEFAULT: "var(--radius-xs)",
				...Object.fromEntries(radii.slice(1).map((name) => [name, `var(--radius-${name})`])),
			},
		},
	},
};
