import adapter from "@sveltejs/adapter-static";
import { sveltekit } from "@sveltejs/kit/vite";
import { sveltynx } from "@sveltynx/kit";
import { defineConfig } from "vite";

// The live examples of the docs. They are static files in the website, at /demos.
const out = "../../website/public/demos";

export default defineConfig({
	plugins: [
		sveltynx(),
		sveltekit({
			adapter: adapter({ pages: out, assets: out, strict: true }),
			paths: { base: "/demos", relative: false },
			prerender: { crawl: false, entries: ["*"] },
		}),
	],
});
