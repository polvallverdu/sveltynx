import lynx from "@lynx-js/tailwind-preset";
import devices from "sveltynx/tailwind";

/** The colors are in `src/app.css`, for light and for dark. */
const colors = [
	"background",
	"foreground",
	"card",
	"primary",
	"primary-foreground",
	"secondary",
	"muted-foreground",
	"destructive",
	"destructive-foreground",
	"border",
	"input",
];

/** @type {import("tailwindcss").Config} */
export default {
	content: ["./src/**/*.{svelte,js,ts}"],
	presets: [lynx],
	plugins: [devices],
	theme: {
		extend: { colors: Object.fromEntries(colors.map((name) => [name, `var(--${name})`])) },
	},
};
