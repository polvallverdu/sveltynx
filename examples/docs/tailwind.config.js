import fs from "node:fs";
import lynx from "@lynx-js/tailwind-preset";
import devices from "sveltynx/tailwind";
import { themeOf } from "./tailwind.theme.js";

/** The colors and radii are in `src/theme.json`. `sveltynx theme` writes them to `src/app.css`. */
const theme = JSON.parse(fs.readFileSync(new URL("./src/theme.json", import.meta.url), "utf8"));

/** @type {import("tailwindcss").Config} */
export default {
	// The docs pages too, so code typed into an example finds the classes they mention.
	content: ["./src/**/*.{svelte,js,ts}", "../../website/src/content/**/*.mdx"],
	presets: [lynx],
	plugins: [devices],
	theme: themeOf(theme),
};
