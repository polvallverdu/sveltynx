import { fileURLToPath } from "node:url";
import { type CompileOptions, compile } from "svelte/compiler";
import { chain, toElements } from "sveltynx/internal/to-elements";
import { toNative } from "./to-native.js";

/** The part of Rspack's loader context this loader uses. */
interface LoaderContext {
	readonly resourcePath: string;
	/** Whether the build replaces modules while the app runs. */
	readonly hot?: boolean;
	readonly resourceQuery: string;
	readonly context: string;
	readonly mode: string;
	/** What the app's own options say, from `app-options.ts`. */
	getOptions(): CompileOptions;
	utils: { contextify(context: string, request: string): string };
	callback(error: Error | null, code?: string, map?: unknown): void;
	emitWarning(warning: Error): void;
}

const THIS_FILE = fileURLToPath(import.meta.url);
/** By path, since a component may come from a package that does not depend on Sveltynx. */
const RENDERER = fileURLToPath(import.meta.resolve("sveltynx/renderer"));
const CSS_QUERY = "?sveltynx-css";

/**
 * Svelte writes `.a .b` as `.a.svelte-x .b:where(.svelte-x)`, and Lynx drops a rule that has
 * `:where`. Without it the rule matches the same elements, with one more class of weight.
 */
const unwrapWhere = (css: string) => css.replace(/:where\((\.svelte-[\w-]+)\)/g, "$1");

/**
 * Svelte writes its hot update for Vite, whose `accept` hands over the new module. Rspack's does
 * not, so the old component is kept in `data` and the new one, once it runs, takes its place.
 */
export function forRspack(code: string): string {
	return code.replace(
		/^if \(import\.meta\.hot\) \{\n\t(\w+) = \$\.hmr\(\1\);\n[\s\S]*?\n\}$/m,
		(_, name: string) =>
			[
				"if (import.meta.webpackHot) {",
				`\t${name} = $.hmr(${name});`,
				"\tvar $$hot = import.meta.webpackHot;",
				`\tif ($$hot.data && $$hot.data.component) $$hot.data.component[$.HMR].update(${name});`,
				`\t$$hot.dispose(function (data) { data.component = ${name}; });`,
				"\t$$hot.accept();",
				"}",
			].join("\n"),
	);
}

/** Compiles a component for Lynx. Its `<style>` comes back through this loader as a CSS module. */
export default function svelteLoader(this: LoaderContext, source: string): void {
	try {
		const elements = toElements(source, this.resourcePath, true);
		const options = this.getOptions();
		const native = toNative(
			elements?.code ?? source,
			this.resourcePath,
			options.preserveWhitespace,
		);
		const map =
			native.map && elements ? chain(native.map, elements.map) : (native.map ?? elements?.map);
		const result = compile(native.code, {
			...options,
			filename: this.resourcePath,
			sourcemap: map,
			generate: "client",
			css: "external",
			dev: this.mode === "development",
			experimental: { ...options.experimental, customRenderer: RENDERER },
			...(this.hot && {
				hmr: true,
				// By file, so a change of style only changes the style, and no component is made again.
				cssHash: ({ hash, filename }) => `svelte-${hash(filename)}`,
			}),
		});
		if (this.resourceQuery === CSS_QUERY) {
			this.callback(null, unwrapWhere(result.css?.code ?? ""), result.css?.map);
			return;
		}
		for (const warning of result.warnings) this.emitWarning(new Error(warning.message));
		const code = this.hot ? forRspack(result.js.code) : result.js.code;
		if (!result.css?.code) {
			this.callback(null, code, result.js.map);
			return;
		}
		// `name.css!=!request` makes the request match the rules for `name.css`. The options go along, as
		// the component is compiled again: without `async` an `await` in it is an error.
		const loader = `${THIS_FILE}?${JSON.stringify(options)}`;
		const request = this.utils.contextify(
			this.context,
			`${this.resourcePath}.css!=!${loader}!${this.resourcePath}${CSS_QUERY}`,
		);
		// Imports are hoisted, so the end of the file keeps the source map's lines right.
		this.callback(null, `${code}\nimport ${JSON.stringify(request)};\n`, result.js.map);
	} catch (error) {
		this.callback(error as Error);
	}
}
