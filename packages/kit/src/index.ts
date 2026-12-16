import { toWeb } from "./to-web.js";

export { toWeb } from "./to-web.js";

/** The Vite plugin for the website. Put it before `sveltekit()`, so Svelte compiles its output. */
export function sveltynx() {
	return {
		name: "sveltynx",
		enforce: "pre" as const,
		config: () => ({
			// Vite has to read it to find the elements' stylesheet when it renders on the server.
			ssr: { noExternal: ["@sveltynx/kit"] },
			// Vite would move its code away from the worker and the WebAssembly next to it.
			optimizeDeps: { exclude: ["@sveltynx/sqlite", "@sqlite.org/sqlite-wasm"] },
		}),
		transform: {
			filter: { id: /\.svelte$/ },
			handler: (code: string, id: string) => toWeb(code, id),
		},
	};
}
