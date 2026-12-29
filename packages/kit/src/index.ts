import fs from "node:fs";
import type { ServerResponse } from "node:http";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { toElements } from "sveltynx/internal/to-elements";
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

/** The map that `maps.web` chose, and Google's key for it, which a web page shows anyway. */
async function webMaps(root: string): Promise<{ provider: string; googleMapsApiKey?: string }> {
	const file = ["sveltynx.config.js", "sveltynx.config.ts"]
		.map((name) => path.join(root, name))
		.find((name) => fs.existsSync(name));
	const config = file
		? (
				(await import(pathToFileURL(file).href)) as {
					default?: { maps?: { web?: string; googleMapsApiKey?: { web?: string } } };
				}
			).default
		: undefined;
	const provider = config?.maps?.web ?? "maplibre";
	if (provider !== "google") return { provider };
	const key = config?.maps?.googleMapsApiKey?.web ?? process.env.GOOGLE_MAPS_WEB_API_KEY;
	return { provider, ...(key && { googleMapsApiKey: key }) };
}

/** The app's files of remote functions, as addresses on Vite's server. */
export function remoteFiles(root: string): string[] {
	const source = path.join(root, "src");
	if (!fs.existsSync(source)) return [];
	return fs
		.readdirSync(source, { recursive: true, encoding: "utf8" })
		.map((file) => `/src/${file.split(path.sep).join("/")}`)
		.filter((file) => /[/.]remote\.[^/.]+(?:\.[jt]s)?$/.test(file));
}

/** The part of Rollup's that is used here. */
interface PluginContext {
	environment: { name: string };
	emitFile(file: { type: "asset"; fileName: string; source: Uint8Array }): void;
}

type Files = Map<string, Buffer | string>;

/**
 * The website's icons and manifest, which `@sveltynx/cli` makes from `sveltynx.config.js`. An app
 * without the CLI has none.
 */
async function readWebFiles(root: string): Promise<Files> {
	let entry: string;
	try {
		entry = createRequire(path.join(root, "package.json")).resolve("@sveltynx/cli/icons");
	} catch {
		return new Map();
	}
	const { readWebIcons } = (await import(pathToFileURL(entry).href)) as {
		readWebIcons(root: string): Promise<Files | undefined>;
	};
	return (await readWebIcons(root)) ?? new Map();
}

const TYPES: Record<string, string> = {
	".png": "image/png",
	".webmanifest": "application/manifest+json",
};

/** The elements of Lynx that `src/elements` takes from its package for the web. */
const ELEMENTS = [
	"ScrollView",
	"XImage",
	"XList",
	"XOverlayNg",
	"XRefreshView",
	"XSvg",
	"XText",
	"XView",
	"XViewpagerNg",
];

/** What `svelte-check` and the editor read of the Svelte options, from SvelteKit's own plugin. */
interface SvelteOptions {
	preprocess?: object | object[];
}

/**
 * The editor and `svelte-check` compile a component without this plugin, only to warn. To them
 * `<View class="box">` is a component, and `.box` in its `<style>` a rule that nothing has. So they get
 * the change to elements as a preprocessor. In a build it finds nothing left to change.
 */
const preprocessor = {
	name: "sveltynx",
	markup: ({ content, filename }: { content: string; filename?: string }) =>
		toElements(content, filename) ?? undefined,
};

/** The Vite plugin for the website. Put it before `sveltekit()`, so Svelte compiles its output. */
export function sveltynx() {
	let root = process.cwd();
	let webFiles: Promise<Files> | undefined;
	const files = () => {
		webFiles ??= readWebFiles(root);
		return webFiles;
	};
	return {
		name: "sveltynx",
		enforce: "pre" as const,
		config({ root: own = process.cwd() }: { root?: string }) {
			root = path.resolve(own);
			const { ours, users } = modules(root);
			const theme = path.join(root, "src/theme.json");
			const config = {
				// As in the phone's build, a package made for `expo-sqlite` gets `@sveltynx/sqlite`. It comes
				// from the app, as that package does not have it.
				resolve: {
					alias: [
						...ours.map((name) => ({
							find: new RegExp(`^expo-${name}(?=/|$)`),
							replacement: `@sveltynx/${name}`,
						})),
						// The colors of the app, for the package's controls.
						...(fs.existsSync(theme)
							? [{ find: /^@sveltynx\/kit\/theme$/, replacement: theme }]
							: []),
					],
					dedupe: ours.map((name) => `@sveltynx/${name}`),
				},
				// Vite has to read the kit to find the elements' stylesheet when it renders on the server, and
				// the others to put the right name in place of Expo's.
				ssr: { noExternal: ["@sveltynx/kit", ...users] },
				// An adapter may have Vite prepare the server's packages too, as Cloudflare's does. The scan for
				// them does not see the imports that `toWeb` adds, and one that is found by a request breaks it.
				environments: { ssr: { optimizeDeps: { exclude: ["@sveltynx/kit"] } } },
				// Vite would move its code away from the worker and the WebAssembly next to it.
				// And it would load the page again when a page first reads a code.
				optimizeDeps: {
					exclude: [
						// It would compile the components without `toWeb`, so `<view>` and `<text>` would be SVG's.
						"@sveltynx/kit",
						"@sveltynx/sqlite",
						"@sqlite.org/sqlite-wasm",
						"@sveltynx/camera",
						// Its code reads what `define` above puts there.
						"@sveltynx/maps",
						"barcode-detector",
						"zxing-wasm",
					],
					// These it has to prepare. Found later, by the first page that has them, they would make it
					// load that page again.
					include: [
						...ELEMENTS.map((name) => `@sveltynx/kit > @lynx-js/web-elements/${name}`),
						...(ours.includes("video")
							? ["hlsjs-video", "html/video/player", "html/video/skin", "html/i18n"].map(
									(name) => `@sveltynx/video > @videojs/${name}`,
								)
							: []),
					],
				},
			};
			// What `@sveltynx/maps` draws with on the website, from sveltynx.config.js. Only then does
			// the hook wait, to read it.
			if (!ours.includes("maps")) return config;
			return webMaps(root).then((maps) => ({
				...config,
				define: { __SVELTYNX_MAPS__: JSON.stringify(maps) },
			}));
		},
		configResolved(config: {
			plugins: readonly { name: string; api?: { options?: SvelteOptions } }[];
		}) {
			const kit = config.plugins.find(({ name }) => name === "vite-plugin-sveltekit-setup");
			const options = kit?.api?.options;
			if (options) options.preprocess = [preprocessor, options.preprocess ?? []].flat();
		},
		/**
		 * Serves the icons and the manifest while developing, and tells SvelteKit of the remote files
		 * that a phone calls.
		 */
		configureServer(server: {
			environments: { ssr: { transformRequest(url: string): Promise<unknown> } };
			middlewares: {
				use(
					handle: (request: { url?: string }, response: ServerResponse, next: () => void) => void,
				): void;
			};
		}) {
			// SvelteKit's development server knows a remote file once it read it, which a page in a browser
			// makes it do. A phone calls the functions without such a page.
			const asked = new Set<string>();
			const read = new Set<string>();
			server.middlewares.use((request, _, next) => {
				const hash = /\/remote\/(\w+)\//.exec(request.url ?? "")?.[1];
				if (!hash || asked.has(hash)) return next();
				asked.add(hash);
				const fresh = remoteFiles(root).filter((file) => !read.has(file));
				Promise.all(
					fresh.map(async (file) => {
						await server.environments.ssr.transformRequest(file);
						read.add(file);
					}),
				).then(
					() => next(),
					(error: Error) => {
						// SvelteKit says what is wrong with the file, once it runs it.
						console.error(error.message);
						asked.delete(hash);
						next();
					},
				);
			});
			server.middlewares.use((request, response, next) => {
				const name = request.url?.split("?")[0]?.slice(1);
				if (!name?.startsWith("_sveltynx/")) return next();
				files().then(
					(all) => {
						const file = all.get(name);
						if (file === undefined) return next();
						response.setHeader("Content-Type", TYPES[path.extname(name)] ?? "text/plain");
						response.end(file);
					},
					(error: Error) => {
						response.statusCode = 500;
						response.end(error.message);
					},
				);
			});
		},
		/**
		 * Puts the icons and the manifest on the website, and the phone's bundle, where installed apps
		 * look for a newer one.
		 */
		async generateBundle(this: PluginContext) {
			if (this.environment.name !== "client") return;
			for (const [fileName, content] of await files()) {
				this.emitFile({ type: "asset", fileName, source: Buffer.from(content) });
			}
			// "sveltynx build" sets it.
			const folder = process.env.SVELTYNX_UPDATE;
			if (!folder) return;
			for (const file of fs.readdirSync(folder, { recursive: true, encoding: "utf8" })) {
				const full = path.join(folder, file);
				if (fs.statSync(full).isDirectory()) continue;
				const fileName = `_app/sveltynx/${file.split(path.sep).join("/")}`;
				this.emitFile({ type: "asset", fileName, source: fs.readFileSync(full) });
			}
		},
		transform: {
			// In development Vite adds its version to the address of a package's file: `Header.svelte?v=1a2b`.
			filter: { id: /\.svelte(?:\?v=[\w.-]+)?$/ },
			handler: (code: string, id: string) => toWeb(code, id.replace(/\?.*/, "")),
		},
	};
}
