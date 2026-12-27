import lynx from "@lynx-js/tailwind-preset";
import devices from "sveltynx/tailwind";

/** @type {import("tailwindcss").Config} */
export default {
	content: ["./src/**/*.{svelte,js}"],
	presets: [lynx],
	plugins: [devices],
};
