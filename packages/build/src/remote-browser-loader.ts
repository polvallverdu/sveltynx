interface LoaderContext {
	readonly resourcePath: string;
	/** Where the files of `@sveltynx/kit/native` are, as SvelteKit does not depend on them. */
	getOptions(): { globals: string; form: string };
	callback(error: Error | null, code?: string): void;
}

/** What `@sveltynx/kit/native/remote-globals` has. A command reads a file, and a form only sends it. */
const GLOBALS = [
	"fetch",
	"File",
	"Blob",
	"FormData",
	"HTMLElement",
	"HTMLFormElement",
	"FinalizationRegistry",
	"__SVELTEKIT_DEV__",
];
const ATTACHED = /(\n\s*)element = form;\n/;

/**
 * Gives SvelteKit's remote functions what they take from a browser, as imports. The names are not
 * global, so an app that asks for `HTMLElement` still hears that there is none.
 */
export default function remoteBrowserLoader(this: LoaderContext, source: string): void {
	const { globals, form } = this.getOptions();
	const isShared = /[\\/]shared\.js$/.test(this.resourcePath);
	const code = source.replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, "");
	const names = GLOBALS.filter((name) => new RegExp(`(?<![\\w.'])${name}\\b(?!')`).test(code)).map(
		(name) => (name === "File" && isShared ? "ReadableFile as File" : name),
	);
	let added = names.length
		? `import { ${names.join(", ")} } from ${JSON.stringify(globals)}; `
		: "";
	if (/[\\/]form\.svelte\.js$/.test(this.resourcePath)) {
		if (!ATTACHED.test(source)) {
			this.callback(
				new Error(
					"This version of SvelteKit has forms that Sveltynx does not know. Use the one it asks for",
				),
			);
			return;
		}
		added += `import { phoneForm } from ${JSON.stringify(form)}; `;
		source = source.replace(ATTACHED, "$1form = phoneForm(form); element = form;\n");
	}
	this.callback(null, added + source);
}
