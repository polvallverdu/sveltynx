import { compileModule, type ModuleCompileOptions } from "svelte/compiler";

interface LoaderContext {
	readonly resourcePath: string;
	readonly mode: string;
	/** What the app's own options say, from `app-options.ts`. */
	getOptions(): ModuleCompileOptions;
	callback(error: Error | null, code?: string, map?: unknown): void;
}

/** Compiles the runes in a `.svelte.js` or `.svelte.ts` file. */
export default function svelteModuleLoader(this: LoaderContext, source: string): void {
	try {
		const { js } = compileModule(source, {
			...this.getOptions(),
			filename: this.resourcePath,
			generate: "client",
			dev: this.mode === "development",
		});
		this.callback(null, js.code, js.map);
	} catch (error) {
		this.callback(error as Error);
	}
}
