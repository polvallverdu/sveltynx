import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Rspack } from "@lynx-js/rspeedy";

/**
 * SvelteKit's remote functions in the phone's build. As in a browser, a `*.remote.ts` becomes
 * functions that call the server, by SvelteKit's own client code, and nothing of the file itself
 * gets into the app. `remote-loader.ts` writes them.
 */

/** As SvelteKit has it, with the two files it allows: `posts.remote.ts` and `remote.ts`. */
export const REMOTE = /[\\/.]remote\.[^\\/]+$/;

export type Kind = "query" | "query_batch" | "query_live" | "command" | "form" | "prerender";

/** A file of a package is one only if the package is made for SvelteKit, as on the website. */
export function isRemote(file: string): boolean {
	if (!REMOTE.test(file)) return false;
	if (!file.includes("node_modules")) return true;
	for (let folder = path.dirname(file); ; folder = path.dirname(folder)) {
		const about = path.join(folder, "package.json");
		if (fs.existsSync(about)) {
			const { name, peerDependencies } = JSON.parse(fs.readFileSync(about, "utf8"));
			if (peerDependencies?.["@sveltejs/kit"]) return true;
			if (name) return false;
		}
		if (path.basename(folder) === "node_modules" || folder === path.dirname(folder)) return false;
	}
}

/**
 * The names and kinds of a file's functions, from SvelteKit itself: its development server runs the
 * file. That is only for those that the code alone does not tell, such as `guarded(query, ...)`. It
 * is a process of its own, as the file may connect to a database and never let go of it.
 */
export function askSvelteKit(root: string, file: string): Promise<Map<string, Kind>> {
	const script = fileURLToPath(new URL("./remote-kinds.js", import.meta.url));
	return new Promise((resolve, reject) => {
		execFile(
			process.execPath,
			[script, root, file],
			{ cwd: root, timeout: 60_000, maxBuffer: 1 << 26 },
			(error, output, errors) => {
				const found = /^sveltynx:kinds (.*)$/m.exec(output)?.[1];
				if (found) resolve(new Map(JSON.parse(found)));
				else reject(new Error(`${file} did not run: ${errors || error?.message}`));
			},
		);
	});
}

const CLIENT = /[\\/]@sveltejs[\\/]kit[\\/]src[\\/]runtime[\\/]/;
/** The files of SvelteKit that want something of a browser. */
export const BROWSER_FILES =
	/[\\/]@sveltejs[\\/]kit[\\/]src[\\/]runtime[\\/](?:client[\\/]remote-functions[\\/].*|shared|form-utils)\.js$/;

/** The file of `@sveltynx/kit/native` that takes the place of what SvelteKit's code asks for. */
export function replacement(request: string, context: string): string | undefined {
	const from = `${context}/`;
	if (!CLIENT.test(from) && !/[\\/]@sveltejs[\\/]kit[\\/]src[\\/]messages[\\/]/.test(from)) return;
	if (request === "esm-env") return "remote-env";
	if (["#app/state/client", "#app/paths", "#app/internal/transport"].includes(request)) {
		return "remote-client";
	}
	if (!/[\\/]remote-functions[\\/]/.test(from)) return;
	if (/^(?:\.\.\/)+(?:client|fetcher)\.js$/.test(request)) return "remote-client";
	if (request === "svelte/events") return "remote-form";
	if (/^(?:\.\.\/)+form-utils\.js$/.test(request)) return "remote-form-utils";
	return;
}

interface Tools {
	root: string;
	appDir: string;
	isEnabled: boolean;
	/** Finds a file as the app does. */
	resolve(specifier: string): string;
}

/** Adds the rules, and what stands in for SvelteKit's browser code. */
export function addRemoteFunctions(
	{ root, appDir, isEnabled, resolve }: Tools,
	config: Rspack.Configuration,
	rspack: typeof Rspack.rspack,
): void {
	const loader = (name: string) => fileURLToPath(new URL(`./${name}.js`, import.meta.url));
	config.module ??= {};
	config.module.rules ??= [];
	const ours = (name: string) => resolve(`@sveltynx/kit/native/${name}`);
	const kit = path.join(path.dirname(resolve("@sveltejs/kit/package.json")), "src/runtime");
	config.module.rules.push({
		test: isRemote,
		enforce: "pre",
		use: [
			{
				loader: loader("remote-loader"),
				options: { root, isEnabled, kit, live: isEnabled ? ours("remote-live") : "" },
			},
			// The loader reads JavaScript. The last one runs first.
			{
				loader: "builtin:swc-loader",
				options: { jsc: { target: "esnext", parser: { syntax: "typescript" } } },
			},
		],
	});
	if (!isEnabled) return;
	config.module.rules.push({
		test: BROWSER_FILES,
		enforce: "pre",
		use: [
			{
				loader: loader("remote-browser-loader"),
				options: { globals: ours("remote-globals.svelte"), form: ours("remote-form") },
			},
		],
	});
	config.resolve ??= {};
	config.resolve.alias = {
		...config.resolve.alias,
		"#kit/form-utils$": path.join(kit, "form-utils.js"),
	};
	config.plugins ??= [];
	config.plugins.push(
		new rspack.DefinePlugin({ __SVELTYNX_APP_DIR__: JSON.stringify(appDir) }),
		new rspack.NormalModuleReplacementPlugin(
			/^(?:esm-env$|svelte\/events$|#app\/|\.\.?\/)/,
			(resource) => {
				const name = replacement(resource.request, resource.context ?? "");
				if (name) resource.request = ours(name);
			},
		),
	);
}
