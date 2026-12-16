import { type AnyNode, parse } from "acorn";

interface LoaderContext {
	callback(error: Error | null, code?: string, map?: unknown): void;
}

/**
 * Rewrites two things Lynx's engine cannot read, each of which stops the whole bundle:
 * - `0n` becomes `BigInt("0")`, as its bytecode cannot hold a BigInt. tailwind-variants has some.
 * - `\\-` in a regular expression with the `u` flag becomes `\\x2d`. Svelte has one in development.
 */
export default function engineLoader(this: LoaderContext, source: string, map?: unknown): void {
	if (!/\dn\b|\\-.*\/[a-z]*u/.test(source)) {
		this.callback(null, source, map);
		return;
	}
	const found: { start: number; end: number; code: string }[] = [];
	try {
		const visit = (node: unknown): void => {
			if (Array.isArray(node)) node.forEach(visit);
			else if (node && typeof node === "object") {
				const { type, start, end, bigint, regex } = node as AnyNode & {
					bigint?: string | null;
					regex?: { pattern: string; flags: string };
				};
				if (type === "Literal" && bigint) found.push({ start, end, code: `BigInt("${bigint}")` });
				if (type === "Literal" && regex?.flags.includes("u")) {
					const pattern = regex.pattern.replace(/\\[\s\S]/g, (pair) =>
						pair === "\\-" ? "\\x2d" : pair,
					);
					if (pattern !== regex.pattern) {
						found.push({ start, end, code: `/${pattern}/${regex.flags}` });
					}
				}
				Object.values(node).forEach(visit);
			}
		};
		visit(parse(source, { ecmaVersion: "latest", sourceType: "module" }));
	} catch {
		// CommonJS that is not a valid module. The bundler reports real mistakes.
		this.callback(null, source, map);
		return;
	}
	for (const { start, end, code } of found.sort((a, b) => b.start - a.start)) {
		source = `${source.slice(0, start)}${code}${source.slice(end)}`;
	}
	this.callback(null, source, map);
}
