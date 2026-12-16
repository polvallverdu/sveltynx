import { fileURLToPath } from "node:url";
import { compile } from "svelte/compiler";
import { toNative } from "./to-native.js";

/** The part of Rspack's loader context this loader uses. */
interface LoaderContext {
	readonly resourcePath: string;
	readonly resourceQuery: string;
	readonly context: string;
	readonly mode: string;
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

/** Compiles a component for Lynx. Its `<style>` comes back through this loader as a CSS module. */
export default function svelteLoader(this: LoaderContext, source: string): void {
	try {
		const native = toNative(source, this.resourcePath);
		const result = compile(native.code, {
			filename: this.resourcePath,
			sourcemap: native.map,
			generate: "client",
			css: "external",
			dev: this.mode === "development",
			experimental: { customRenderer: RENDERER },
		});
		if (this.resourceQuery === CSS_QUERY) {
			this.callback(null, unwrapWhere(result.css?.code ?? ""), result.css?.map);
			return;
		}
		for (const warning of result.warnings) this.emitWarning(new Error(warning.message));
		if (!result.css?.code) {
			this.callback(null, result.js.code, result.js.map);
			return;
		}
		// `name.css!=!request` makes the request match the rules for `name.css`.
		const request = this.utils.contextify(
			this.context,
			`${this.resourcePath}.css!=!${THIS_FILE}!${this.resourcePath}${CSS_QUERY}`,
		);
		// Imports are hoisted, so the end of the file keeps the source map's lines right.
		this.callback(null, `${result.js.code}\nimport ${JSON.stringify(request)};\n`, result.js.map);
	} catch (error) {
		this.callback(error as Error);
	}
}
