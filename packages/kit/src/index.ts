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
		}),
		transform: {
			filter: { id: /\.svelte$/ },
			handler: (code: string, id: string) => toWeb(code, id),
		},
	};
}
