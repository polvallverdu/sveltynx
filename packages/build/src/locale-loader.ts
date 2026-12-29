interface LoaderContext {
	callback(error: Error | null, code?: string, map?: unknown): void;
}

/** The names that `index.ts` has the bundler resolve to `install` of `locale-methods.ts` and `normalize.ts`. */
export const INSTALL = "__sveltynx_locale_methods";
export const INSTALL_NORMALIZE = "__sveltynx_normalize";

const USED = /\.\s*(toLocale(Date|Time)?String|localeCompare)\b/;
/** A file that also names a form. Without one there is nothing to do, and `path.normalize()` is no text's. */
const NORMALIZED = /\.\s*normalize\b/;
const FORM = /\bNFK?[CD]\b/;

/**
 * Adds the methods of values that need the phone, such as `price.toLocaleString("de-DE")` and
 * `name.normalize("NFD")`, for a file that has one. The bundler sees the name `Intl` by itself, and
 * cannot see these.
 */
export default function localeLoader(this: LoaderContext, source: string, map?: unknown): void {
	// On the first line, so that the source map stays right.
	let added = "";
	if (USED.test(source)) added += `${INSTALL}();`;
	if (NORMALIZED.test(source) && FORM.test(source)) added += `${INSTALL_NORMALIZE}();`;
	this.callback(null, added + source, map);
}
