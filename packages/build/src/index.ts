import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CssExtractRspackPlugin } from "@lynx-js/css-extract-webpack-plugin";
import type { RsbuildPlugin, Rspack } from "@lynx-js/rspeedy";
import { RuntimeWrapperWebpackPlugin } from "@lynx-js/runtime-wrapper-webpack-plugin";
import {
	LynxEncodePlugin,
	LynxTemplatePlugin,
	WebEncodePlugin,
} from "@lynx-js/template-webpack-plugin";
import { GLOBALS } from "sveltynx/globals";
import { type AppOptions, chooseOptions, readAppOptions } from "./app-options.js";
import { DevServer } from "./dev-server.js";
import { writePublicEnv } from "./env.js";
import { INSTALL, INSTALL_NORMALIZE } from "./locale-loader.js";
import { MainThreadPlugin } from "./main-thread-plugin.js";
import { addRemoteFunctions } from "./remote.js";
import { writeEntry } from "./routes.js";

const MAIN_THREAD = "sveltynx:main-thread";
const BACKGROUND = "sveltynx:background";

const resolve = (specifier: string) => fileURLToPath(import.meta.resolve(specifier));

const isInstalled = (require: NodeJS.Require, name: string) =>
	(require.resolve.paths(name) ?? []).some((folder) => fs.existsSync(path.join(folder, name)));

export interface Options {
	/**
	 * Makes the app from SvelteKit's `src/routes` instead of an entry file. It needs `@sveltynx/kit`.
	 * `server` is the website's address, where the released app sends its requests.
	 */
	routes?: boolean | { source?: string; server?: string };
	/**
	 * The file that defines the app's background tasks, which the phone runs without a page. By
	 * default `src/tasks.ts` or `src/tasks.js`, if there is one.
	 */
	tasks?: string;
	/** What draws the controls of `@sveltynx/kit/components` on each platform. */
	design?: { android?: string; ios?: string };
	/** What the development server answers at `/__sveltynx/manifest`: the project's name, ports and native packages. */
	devManifest?: () => unknown;
}

/** SvelteKit's modules, and the files that stand in for them on the phone. */
const APP_MODULES = ["state", "navigation", "forms", "paths", "env"];

/**
 * The Rspeedy plugin. The app and Svelte run on Lynx's main thread, so that half of the bundle
 * holds them, and the background half holds only Sveltynx's bridges.
 */
/** The background half's own entry, which loads the tasks in the engine that runs them. */
export const tasksEntry = (file: string) => `import { runTasks } from "sveltynx/tasks";
runTasks(() => import(/* webpackMode: "eager" */ ${JSON.stringify(file)}));
`;

export function findTasks(root: string, file: string | undefined): string | undefined {
	if (file) return path.resolve(root, file);
	for (const name of ["tasks.ts", "tasks.js"]) {
		const found = path.join(root, "src", name);
		if (fs.existsSync(found)) return found;
	}
	return undefined;
}

export function sveltynx({ routes, tasks, design, devManifest }: Options = {}): RsbuildPlugin {
	return {
		name: "sveltynx",
		async setup(api) {
			const root = api.context.rootPath;
			const source = path.resolve(root, (typeof routes === "object" && routes.source) || "src");
			// The app's own copy, since this package does not bring one.
			const fromApp = createRequire(path.join(root, "package.json"));
			const generated = path.join(root, ".sveltynx");
			const entry = path.join(generated, "entry.js");
			const publicEnv = path.join(generated, "env.js");
			const tasksFile = findTasks(root, tasks);
			const backgroundTasks = path.join(generated, "tasks.js");
			if (tasksFile) {
				fs.mkdirSync(generated, { recursive: true });
				fs.writeFileSync(backgroundTasks, tasksEntry(tasksFile));
			}
			let folders: string[] = [];
			const writeRoutes = () => {
				const server = (typeof routes === "object" && routes.server) || "";
				const fresh = writeEntry(source, server);
				folders = fresh.folders;
				fs.mkdirSync(generated, { recursive: true });
				const old = fs.existsSync(entry) ? fs.readFileSync(entry, "utf8") : "";
				if (old !== fresh.code) fs.writeFileSync(entry, fresh.code);
			};
			let app: AppOptions = chooseOptions();
			if (routes) {
				writeRoutes();
				const isDev = api.context.action === "dev";
				app = await readAppOptions(root, isDev);
				if (app.ignored.length) {
					api.logger.warn(
						`The phone's build does not use ${app.ignored.join(", ")} of sveltekit() in your Vite config. Only the website does.`,
					);
				}
				fs.writeFileSync(publicEnv, await writePublicEnv(source, isDev));
			}

			/** Whether changed modules go into the running app: in development, on the phone. */
			const isHot = (environment: string) =>
				api.context.action === "dev" && environment !== "web" && !environment.startsWith("web-");

			const devServer = new DevServer(
				root,
				(file) => {
					const asset = compilation?.getAsset(file);
					return asset && String(asset.source.source());
				},
				devManifest,
				() => compilation?.getAssets().map(({ name }) => name) ?? [],
			);
			let compilation: Rspack.Compilation | undefined;
			api.onBeforeStartDevServer(({ server }) => {
				server.middlewares.use(devServer.middleware);
			});
			api.onAfterDevCompile(({ stats }) => {
				compilation = "stats" in stats ? stats.stats[0]?.compilation : stats.compilation;
				const hash = compilation?.hash ?? undefined;
				if (!stats.hasErrors()) return devServer.send({ type: "built", ...(hash && { hash }) });
				const { errors = [] } = stats.toJson({ all: false, errors: true });
				// biome-ignore lint/suspicious/noControlCharactersInRegex: the colors for a terminal.
				const message = errors.map((error) => error.message.replace(/\u001b\[\d+m/g, ""));
				devServer.send({ type: "error", message: message.join("\n\n") });
			});

			// Rspeedy's own plugins look the template hooks up here.
			api.expose(Symbol.for("LynxTemplatePlugin"), {
				LynxTemplatePlugin: {
					getLynxTemplatePluginHooks:
						LynxTemplatePlugin.getLynxTemplatePluginHooks.bind(LynxTemplatePlugin),
				},
			});

			api.modifyRsbuildConfig((config, { mergeRsbuildConfig }) =>
				mergeRsbuildConfig(config, {
					// Styles go into the bundle as a stylesheet: there is no document to add them to.
					output: {
						injectStyles: false,
						// `dev-server.ts` finds the line of an error with it.
						...(api.context.action === "dev" && {
							sourceMap: { js: "cheap-module-source-map" as const },
						}),
					},
					splitChunks: false,
					...(routes && { source: { entry: { main: entry } } }),
					// Rspeedy's way of reloading is for the background thread. `dev-server.ts` tells the phone
					// to replace modules, which `sveltynx/hot` does on the main thread.
					dev: { hmr: false, liveReload: false },
				}),
			);

			api.modifyRspackConfig((config, { appendPlugins, rspack, environment }) => {
				// Lynx makes a bundle of its own of what `import()` loads, and the main thread, where the app
				// runs, does not get it. In the app's own bundle it is there, and still runs when asked. An
				// app's `tools.rspack` comes after this.
				config.module ??= {};
				config.module.parser ??= {};
				config.module.parser.javascript = {
					dynamicImportMode: "eager",
					...config.module.parser.javascript,
				};
				if (routes) {
					// SvelteKit's `redirect()` asks the browser's `window` for the app's address.
					const kit = path.join(path.dirname(fromApp.resolve("@sveltejs/kit/package.json")), "src");
					config.resolve ??= {};
					config.resolve.alias = {
						...config.resolve.alias,
						"#kit/internal$": path.join(kit, "exports/internal/shared.js"),
					};
					appendPlugins(
						new rspack.NormalModuleReplacementPlugin(/^#internal$/, (resource) => {
							if (!resource.context?.startsWith(kit)) return;
							resource.request = fromApp.resolve("@sveltynx/kit/native/internal");
						}),
					);
					addRemoteFunctions(
						{
							root,
							appDir: app.appDir,
							isEnabled: app.remoteFunctions,
							resolve: (name) => fromApp.resolve(name),
						},
						config,
						rspack,
					);
				}
				if (isHot(environment.name)) {
					appendPlugins(new rspack.HotModuleReplacementPlugin());
					// Lynx's CSS update runs on the background thread. `sveltynx/hot` does its work.
					appendPlugins(
						new rspack.NormalModuleReplacementPlugin(
							/[\\/]css-extract-webpack-plugin[\\/]runtime[\\/]hotModuleReplacement\.cjs$/,
							resolve("sveltynx/hot-style"),
						),
					);
				}
				appendPlugins(
					new rspack.DefinePlugin({ __SVELTYNX_DESIGN__: JSON.stringify(design ?? {}) }),
				);
				const provided: Record<string, [string, string]> = {};
				for (const [name, file] of Object.entries(GLOBALS)) {
					provided[name] = [resolve(`sveltynx/globals/${file}`), name];
				}
				provided[INSTALL] = [resolve("sveltynx/globals/locale-methods"), "install"];
				provided[INSTALL_NORMALIZE] = [resolve("sveltynx/globals/normalize"), "install"];
				if (routes) {
					const file = fromApp.resolve("@sveltynx/kit/native/browser");
					for (const name of ["history", "location"]) provided[name] = [file, name];
				}
				for (const [name, from] of Object.entries(provided)) provided[`globalThis.${name}`] = from;
				appendPlugins(new rspack.ProvidePlugin(provided));
				// Expo's modules have the same functions as Sveltynx's, so a package made for Expo gets
				// `@sveltynx/sqlite` where it asks for `expo-sqlite`.
				appendPlugins(
					new rspack.NormalModuleReplacementPlugin(/^expo-[\w-]+(\/|$)/, (resource) => {
						const ours = resource.request.replace(/^expo-/, "@sveltynx/");
						if (!isInstalled(fromApp, ours.split("/", 2).join("/"))) return;
						resource.request = ours;
						resource.context = root;
					}),
				);
				if (!routes) return;
				appendPlugins({
					apply(compiler: Rspack.Compiler) {
						compiler.hooks.watchRun.tap("sveltynx:routes", writeRoutes);
						compiler.hooks.afterCompile.tap("sveltynx:routes", (compilation) => {
							for (const folder of folders) compilation.contextDependencies.add(folder);
						});
					},
				});
			});

			// Rspeedy has a `WebSocket` for its own way of reloading, which is off. It would take the place
			// of ours, and does not work on the main thread.
			api.modifyBundlerChain({
				order: "post",
				handler: (chain) => void chain.plugins.delete("lynx.hmr.provide.websocket"),
			});

			api.modifyBundlerChain((chain, { environment, CHAIN_ID }) => {
				const isWeb = environment.name === "web" || environment.name.startsWith("web-");

				// Svelte throws on a custom renderer unless one of these conditions is set.
				chain.resolve.conditionNames
					.clear()
					.merge(["svelte-custom-renderer", "svelte", "browser", "import", "module", "default"]);

				if (routes) {
					for (const name of APP_MODULES) {
						chain.resolve.alias.set(
							`$app/${name}$`,
							fromApp.resolve(`@sveltynx/kit/native/${name}`),
						);
					}
					chain.resolve.alias.set("$app/env/public$", publicEnv);
				}
				// The colors of the app, for the controls of `@sveltynx/kit/components`.
				const theme = path.join(source, "theme.json");
				if (fs.existsSync(theme)) chain.resolve.alias.set("@sveltynx/kit/theme$", theme);

				// The main thread's engine reads ES2019, so packages have to be compiled too. Rspeedy does
				// that only for the app's own files.
				const swc = (privateFieldsAsProperties: boolean) => ({
					jsc: {
						target: "es2019",
						parser: { syntax: "ecmascript" },
						assumptions: { privateFieldsAsProperties },
					},
				});
				chain.module
					.rule("sveltynx:component")
					.test(/\.svelte$/)
					.use("swc")
					.loader("builtin:swc-loader")
					.options(swc(true))
					.end()
					.use("svelte")
					.loader(fileURLToPath(new URL("./svelte-loader.js", import.meta.url)))
					.options(app.component);
				const modules = chain.module
					.rule("sveltynx:modules")
					.test(/\.svelte\.[jt]s$/)
					.enforce("pre")
					.use("svelte")
					.loader(fileURLToPath(new URL("./svelte-module-loader.js", import.meta.url)))
					.options(app.module)
					.end();
				// Svelte reads only JavaScript here. The last loader runs first.
				modules
					.use("types")
					.loader("builtin:swc-loader")
					.options({ jsc: { target: "esnext", parser: { syntax: "typescript" } } });
				// Below ES2022 private fields become WeakMaps, which PrimJS never frees in a cycle
				// (lynx-family/primjs#406). Svelte has such cycles, so its fields become properties. That
				// breaks `#field in object`, which other packages may use, so they keep the WeakMaps.
				const svelte = /[\\/]node_modules[\\/](?:svelte|@sveltejs[\\/]kit|sveltynx|@sveltynx)[\\/]/;
				chain.module
					.rule("sveltynx:svelte-packages")
					.test(/\.m?js$/)
					.include.add(svelte)
					.end()
					.use("swc")
					.loader("builtin:swc-loader")
					.options(swc(true));
				chain.module
					.rule("sveltynx:packages")
					.test(/\.m?js$/)
					.include.add(/[\\/]node_modules[\\/]/)
					.end()
					.exclude.add(svelte)
					.end()
					.use("swc")
					.loader("builtin:swc-loader")
					.options(swc(false));

				chain.module
					.rule("sveltynx:engine")
					.test(/\.m?js$/)
					.enforce("pre")
					.use("engine")
					.loader(fileURLToPath(new URL("./engine-loader.js", import.meta.url)));

				chain.module
					.rule("sveltynx:locale-methods")
					.test(/\.(m?[jt]s|svelte)$/)
					.exclude.add(/[\\/]globals[\\/](?:builtins|locale-methods|normalize)\.js$/)
					.end()
					.enforce("post")
					.use("locale-methods")
					.loader(fileURLToPath(new URL("./locale-loader.js", import.meta.url)));

				// After the rules that make JavaScript of an app's own files, which ask for these classes too.
				chain.module
					.rule("sveltynx:instances")
					.test(/\.([cm]?[jt]s|svelte)$/)
					.enforce("post")
					.use("instances")
					.loader(fileURLToPath(new URL("./instance-loader.js", import.meta.url)));

				const css = chain.module.rule(CHAIN_ID.RULE.CSS);
				for (const rule of [css, ...Object.values(css.oneOfs.entries() ?? {})]) {
					// It rewrites CSS for browsers, where Lynx has a parser of its own.
					if (rule.uses.has(CHAIN_ID.USE.LIGHTNINGCSS)) rule.uses.delete(CHAIN_ID.USE.LIGHTNINGCSS);
					if (rule.uses.has(CHAIN_ID.USE.MINI_CSS_EXTRACT)) {
						rule.use(CHAIN_ID.USE.MINI_CSS_EXTRACT).loader(CssExtractRspackPlugin.loader);
					}
				}

				const cssOptions = {
					enableCSSSelector: true,
					enableCSSInvalidation: true,
					enableRemoveCSSScope: true,
				};
				chain
					.plugin(CHAIN_ID.PLUGIN.MINI_CSS_EXTRACT)
					.tap(([options]) => [{ ...options, ...cssOptions }])
					.init((_, args) => new CssExtractRspackPlugin(...args));

				const entries = Object.entries(chain.entryPoints.entries() ?? {});
				chain.entryPoints.clear();
				const folder = isWeb ? "" : ".rspeedy";
				const mainThreadFiles: string[] = [];

				for (const [name, entry] of entries) {
					const imports = entry
						.values()
						.flatMap((value) =>
							typeof value === "string" || Array.isArray(value) ? value : value.import,
						);
					const mainThreadFile = path.posix.join(folder, name, "main-thread.js");
					mainThreadFiles.push(mainThreadFile);
					chain.entry(`${name}__main-thread`).add({
						layer: MAIN_THREAD,
						// The main thread learns the names of the tasks, for `registerTaskAsync`.
						import: [
							resolve("sveltynx/prelude"),
							...(isHot(environment.name) ? [resolve("sveltynx/hot")] : []),
							...(tasksFile ? [tasksFile] : []),
							...imports,
						],
						filename: mainThreadFile,
					});
					chain.entry(name).add({
						layer: BACKGROUND,
						import: [
							resolve("sveltynx/background"),
							...(tasksFile ? [resolve("sveltynx/fills"), backgroundTasks] : []),
						],
						filename: path.posix.join(folder, name, "background.js"),
					});
					chain.plugin(`sveltynx:template-${name}`).use(LynxTemplatePlugin, [
						{
							...LynxTemplatePlugin.defaultOptions,
							...cssOptions,
							dsl: "react_nodiff",
							chunks: [`${name}__main-thread`, name],
							filename: `${name}.${environment.name}.bundle`,
							intermediate: path.posix.join(folder, name),
							// As on the web, so a component's text looks the same on both.
							enableCSSInheritance: true,
							// Before 3.5 Lynx on Android keeps drawing the text of what gets "display: none".
							targetSdkVersion: "3.5",
						},
					]);
				}

				chain.plugin("sveltynx:main-thread").use(MainThreadPlugin, [MAIN_THREAD, mainThreadFiles]);
				if (isWeb) {
					chain.plugin("sveltynx:encode").use(WebEncodePlugin, []);
				} else {
					chain
						.plugin("sveltynx:runtime-wrapper")
						// The main thread's hot updates as well, which `sveltynx/hot` runs as they are.
						.use(RuntimeWrapperWebpackPlugin, [{ test: /^(?!.*main-thread).*\.js$/ }]);
					chain.plugin("sveltynx:encode").use(LynxEncodePlugin, [{}]);
				}
				// Lynx wraps each half in a scope of its own.
				chain.output.set("iife", false);
			});
		},
	};
}
