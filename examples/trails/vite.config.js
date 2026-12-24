import adapter from "@sveltejs/adapter-cloudflare";
import { sveltekit } from "@sveltejs/kit/vite";
import { sveltynx } from "@sveltynx/kit";
import { defineConfig } from "vite";

export default defineConfig({
	plugins: [
		sveltynx(),
		sveltekit({
			adapter: adapter({ remoteBindings: false }),
			// Anyone can publish here, so a page runs only the website's own scripts.
			csp: {
				directives: {
					"default-src": ["self"],
					// SQLite is WebAssembly.
					"script-src": ["self", "wasm-unsafe-eval"],
					"style-src": ["self", "unsafe-inline"],
					"img-src": ["self", "data:", "blob:"],
					"media-src": ["self", "data:", "blob:"],
					"worker-src": ["self", "blob:"],
					// The map, and its heights.
					"connect-src": [
						"self",
						"data:",
						"blob:",
						"https://tiles.openfreemap.org",
						"https://s3.amazonaws.com/elevation-tiles-prod/",
					],
					"object-src": ["none"],
					"base-uri": ["none"],
					"form-action": ["self"],
					"frame-ancestors": ["none"],
				},
			},
		}),
	],
});
