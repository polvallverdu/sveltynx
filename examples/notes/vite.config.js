import adapter from "@sveltejs/adapter-cloudflare";
import { sveltekit } from "@sveltejs/kit/vite";
import { sveltynx } from "@sveltynx/kit";
import { defineConfig } from "vite";

export default defineConfig({
	plugins: [
		sveltynx(),
		sveltekit({
			adapter: adapter({ remoteBindings: false, inspectorPort: false }),
			csp: {
				directives: {
					"default-src": ["self"],
					"script-src": ["self"],
					// The elements that draw the page set styles of their own.
					"style-src": ["self", "unsafe-inline"],
					"img-src": ["self", "blob:", "data:"],
					"object-src": ["none"],
					"base-uri": ["self"],
					"form-action": ["self"],
					"frame-ancestors": ["none"],
				},
			},
			compilerOptions: { experimental: { async: true } },
			experimental: { remoteFunctions: true },
		}),
	],
});
