import { type AnyNode, type Options, parse } from "acorn";

interface LoaderContext {
	callback(error: Error | null, code?: string, map?: unknown): void;
}

/** What a body can be in a browser and not on the phone. Libraries ask for it before each request. */
const NAMES = "ReadableStream|Blob|File";
const USED = new RegExp(`\\binstanceof\\s+(?:globalThis\\s*\\.\\s*)?(?:${NAMES})\\b`);
const CLASS = new RegExp(`^(?:globalThis\\s*\\.\\s*)?(?:${NAMES})$`);

/**
 * Makes `body instanceof Blob` say `false` where there is no `Blob`, instead of throwing.
 *
 * The classes themselves stay away: with one of ours, `typeof ReadableStream === "function"` would tell
 * a library that the phone can stream. Asking first also leaves alone a file that has a `File` of its own,
 * as from `@sveltynx/file-system`.
 */
export default function instanceLoader(this: LoaderContext, source: string, map?: unknown): void {
	if (!USED.test(source)) {
		this.callback(null, source, map);
		return;
	}
	const found: { start: number; end: number }[] = [];
	const visit = (node: unknown): void => {
		if (Array.isArray(node)) node.forEach(visit);
		else if (node && typeof node === "object") {
			const { type } = node as AnyNode;
			if (type === "BinaryExpression") {
				const { operator, right } = node as Extract<AnyNode, { type: "BinaryExpression" }>;
				if (operator === "instanceof" && CLASS.test(source.slice(right.start, right.end))) {
					found.push(right);
				}
			}
			Object.values(node).forEach(visit);
		}
	};
	visit(read(source));
	for (const { start, end } of found.sort((a, b) => b.start - a.start)) {
		const name = source.slice(start, end);
		const code = `(typeof ${name} === "undefined" ? function () {} : ${name})`;
		source = `${source.slice(0, start)}${code}${source.slice(end)}`;
	}
	// Everything stays on its line, which is what the source map tells.
	this.callback(null, source, map);
}

/** Null for what is no JavaScript. The bundler reports real mistakes. */
function read(source: string): AnyNode | null {
	for (const sourceType of ["module", "script"] as const) {
		const options: Options = {
			ecmaVersion: "latest",
			sourceType,
			allowReturnOutsideFunction: true,
			allowHashBang: true,
		};
		try {
			return parse(source, options);
		} catch {
			// CommonJS can have what a module cannot, such as `with`.
		}
	}
	return null;
}
