import fs from "node:fs";
import path from "node:path";
import { toWeb } from "./to-web.js";

export { toWeb } from "./to-web.js";

/**
 * The packages with native code that the app has, such as `sqlite` for `@sveltynx/sqlite`, and the
 * others that can use Expo's package of the same name.
 */
function modules(root: string): { ours: string[]; users: string[] } {
	const read = (...file: string[]) => {
		const full = path.join(root, ...file, "package.json");
		return fs.existsSync(full) ? fs.readFileSync(full, "utf8") : "{}";
	};
	const { dependencies, devDependencies } = JSON.parse(read());
	const all = Object.keys({ ...dependencies, ...devDependencies });
	const ours = all
		.filter((name) => name.startsWith("@sveltynx/"))
		.filter((name) => JSON.parse(read("node_modules", name)).sveltynx)
		.map((name) => name.slice("@sveltynx/".length));
	const users = all.filter((name) => {
		const about = read("node_modules", name);
		return ours.some((module) => about.includes(`expo-${module}"`));
	});
	return { ours, users };
}

/** The Vite plugin for the website. Put it before `sveltekit()`, so Svelte compiles its output. */
export function sveltynx() {
	return {
		name: "sveltynx",
		enforce: "pre" as const,
		config({ root = process.cwd() }: { root?: string }) {
			const { ours, users } = modules(root);
			return {
				// As in the phone's build, a package made for `expo-sqlite` gets `@sveltynx/sqlite`. It comes
				// from the app, as that package does not have it.
				resolve: {
					alias: ours.map((name) => ({
						find: new RegExp(`^expo-${name}(?=/|$)`),
						replacement: `@sveltynx/${name}`,
					})),
					dedupe: ours.map((name) => `@sveltynx/${name}`),
				},
				// Vite has to read the kit to find the elements' stylesheet when it renders on the server, and
				// the others to put the right name in place of Expo's.
				ssr: { noExternal: ["@sveltynx/kit", ...users] },
				// Vite would move its code away from the worker and the WebAssembly next to it.
				optimizeDeps: { exclude: ["@sveltynx/sqlite", "@sqlite.org/sqlite-wasm"] },
			};
		},
		transform: {
			filter: { id: /\.svelte$/ },
			handler: (code: string, id: string) => toWeb(code, id),
		},
	};
}
