interface LoaderContext {
	callback(error: Error | null, code?: string, map?: unknown): void;
}

/** The name that `index.ts` has the bundler resolve to `install` of `locale-methods.ts`. */
export const INSTALL = "__sveltynx_locale_methods";

const USED = /\.\s*(toLocale(Date|Time)?String|localeCompare)\b/;

/**
 * Adds the methods of values that use `Intl`, such as `price.toLocaleString("de-DE")`, for a file
 * that has one. The bundler sees the name `Intl` by itself, and cannot see these.
 */
export default function localeLoader(this: LoaderContext, source: string, map?: unknown): void {
	// On the first line, so that the source map stays right.
	this.callback(null, USED.test(source) ? `${INSTALL}();${source}` : source, map);
}
