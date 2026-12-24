import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";
import type { CompileOptions, ModuleCompileOptions } from "svelte/compiler";

/** What the phone's build takes from the options of `sveltekit()` in the app's Vite config. */
export interface AppOptions {
	/** For `compile`. */
	component: CompileOptions;
	/** For `compileModule`. */
	module: ModuleCompileOptions;
	remoteFunctions: boolean;
	/** The folder of SvelteKit's own addresses on the server, `_app` unless the app changes it. */
	appDir: string;
	/** What the app sets and the phone's build does not do, to say so once. */
	ignored: string[];
}

/** SvelteKit's own options, once its plugin checked them. */
interface KitOptions {
	compilerOptions?: CompileOptions;
	preprocess?: { name?: string } | { name?: string }[];
	extensions?: string[];
	experimental?: { remoteFunctions?: boolean };
	appDir?: string;
}
interface Plugin {
	name: string;
	api?: { options?: KitOptions };
}
/** Vite takes lists in lists, promises, and `false` for a plugin that is off. */
type Nested = unknown;

/** The part of Vite that is used here. It is the app's own, since this package does not bring one. */
interface Vite {
	loadConfigFromFile(
		env: { command: "build" | "serve"; mode: string },
		file: undefined,
		root: string,
		logLevel: "error",
	): Promise<{ config: { plugins?: Nested } } | null>;
}

/** The options that mean the same for the phone. The loader sets those that it decides itself. */
const TAKEN = ["accessors", "compatibility", "immutable", "preserveWhitespace", "runes"] as const;
/** The phone's build decides these, and what the website has is no use there. */
const DECIDED = ["css", "cssHash", "customElement", "dev", "generate", "hmr", "namespace"];

async function flatten(plugins: Nested): Promise<Plugin[]> {
	const plugin = await plugins;
	if (Array.isArray(plugin)) return (await Promise.all(plugin.map(flatten))).flat();
	return plugin ? [plugin as Plugin] : [];
}

/** Chooses from SvelteKit's options what the phone's build can use. */
export function chooseOptions(options: KitOptions = {}): AppOptions {
	const compiler = options.compilerOptions ?? {};
	const { warningFilter } = compiler;
	const module: ModuleCompileOptions = {
		...(warningFilter && { warningFilter }),
		...(compiler.experimental?.async && { experimental: { async: true } }),
	};
	const component: CompileOptions = { ...module };
	for (const name of TAKEN) {
		if (compiler[name] !== undefined) Object.assign(component, { [name]: compiler[name] });
	}
	const own = [options.preprocess ?? []]
		.flat()
		.filter(({ name }) => !name?.startsWith("sveltekit:"));
	return {
		component,
		module,
		remoteFunctions: options.experimental?.remoteFunctions ?? false,
		appDir: options.appDir ?? "_app",
		ignored: [
			...DECIDED.filter((name) => name in compiler).map((name) => `compilerOptions.${name}`),
			...(own.length ? ["preprocess"] : []),
			...((options.extensions ?? []).some((name) => name !== ".svelte") ? ["extensions"] : []),
		],
	};
}

/**
 * Reads the options that the app gives `sveltekit()`, so one place holds them for the website and the
 * phone. It only loads the config: no server starts and no plugin runs.
 */
export async function readAppOptions(root: string, isDev: boolean): Promise<AppOptions> {
	let vite: Vite;
	try {
		const file = createRequire(path.join(root, "package.json")).resolve("vite");
		vite = await import(pathToFileURL(file).href);
	} catch {
		return chooseOptions();
	}
	const loaded = await vite.loadConfigFromFile(
		{ command: isDev ? "serve" : "build", mode: isDev ? "development" : "production" },
		undefined,
		root,
		"error",
	);
	const plugins = await flatten(loaded?.config.plugins);
	const kit = plugins.find(({ name }) => name === "vite-plugin-sveltekit-setup");
	return chooseOptions(kit?.api?.options);
}
