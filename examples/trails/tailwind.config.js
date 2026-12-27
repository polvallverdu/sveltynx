import fs from "node:fs";
import lynx from "@lynx-js/tailwind-preset";
import devices from "sveltynx/tailwind";

/** The colors and radii are in `src/theme.json`. `sveltynx theme` writes them to `src/app.css`. */
const theme = JSON.parse(fs.readFileSync(new URL("./src/theme.json", import.meta.url), "utf8"));
const radii = ["xs", "sm", "md", "lg", "xl", "2xl", "3xl"];

/** @type {import("tailwindcss").Config} */
export default {
	content: ["./src/**/*.{svelte,js,ts}"],
	presets: [lynx],
	plugins: [devices],
	theme: {
		extend: {
			colors: Object.fromEntries(Object.keys(theme.light).map((name) => [name, `var(--${name})`])),
			// Lynx takes one font file for a family, so each weight is a family of its own.
			fontFamily: {
				sans: "Barlow",
				strong: "Barlow SemiBold",
				sign: "Barlow Condensed",
			},
			borderRadius: {
				DEFAULT: "var(--radius-xs)",
				...Object.fromEntries(radii.slice(1).map((name) => [name, `var(--radius-${name})`])),
			},
		},
	},
};
