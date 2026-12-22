import adapter from "@sveltejs/adapter-static";
import { sveltekit } from "@sveltejs/kit/vite";
import { sveltynx } from "@sveltynx/kit";
import { defineConfig } from "vite";

// The live examples of the docs. They are static files in the website, at /demos.
const out = "../../website/public/demos";

/**
 * `src/lib/tailwind.ts` runs Tailwind in the browser. Its preset for Lynx makes a `require` of its
 * own for Tailwind's files, which only Node can, so those become imports.
 */
const presetForBrowsers = {
	name: "preset-for-browsers",
	transform: {
		filter: { id: /tailwind-preset\/dist\/lynx\.js$/ },
		handler: (code) =>
			code
				.replace(/^import \{ createRequire \}.*\n/m, "")
				.replace(/^const helpers_require = .*\n/m, "")
				.replace(/^const (\w+) = helpers_require\((.*)\);$/gm, "import $1 from $2;"),
	},
};

export default defineConfig({
	// Tailwind reads these.
	define: { "process.env.DEBUG": "undefined", "process.env.JEST_WORKER_ID": "undefined" },
	plugins: [
		presetForBrowsers,
		sveltynx(),
		sveltekit({
			adapter: adapter({ pages: out, assets: out, strict: true }),
			paths: { base: "/demos", relative: false },
			prerender: { crawl: false, entries: ["*"] },
		}),
	],
});
