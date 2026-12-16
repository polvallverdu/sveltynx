import { type AnyNode, parse } from "acorn";

interface LoaderContext {
	callback(error: Error | null, code?: string, map?: unknown): void;
}

/**
 * Writes `0n` as `BigInt("0")`. Lynx's bytecode cannot hold a BigInt: the whole bundle fails to load
 * with "BigInt is too large to allocate". tailwind-variants has some.
 */
export default function bigintLoader(this: LoaderContext, source: string, map?: unknown): void {
	if (!/\dn\b/.test(source)) {
		this.callback(null, source, map);
		return;
	}
	const found: { start: number; end: number; value: string }[] = [];
	try {
		const visit = (node: unknown): void => {
			if (Array.isArray(node)) node.forEach(visit);
			else if (node && typeof node === "object") {
				const { type, start, end, bigint } = node as AnyNode & { bigint?: string | null };
				if (type === "Literal" && bigint) found.push({ start, end, value: bigint });
				Object.values(node).forEach(visit);
			}
		};
		visit(parse(source, { ecmaVersion: "latest", sourceType: "module" }));
	} catch {
		// CommonJS that is not a valid module. The bundler reports real mistakes.
		this.callback(null, source, map);
		return;
	}
	for (const { start, end, value } of found.sort((a, b) => b.start - a.start)) {
		source = `${source.slice(0, start)}BigInt("${value}")${source.slice(end)}`;
	}
	this.callback(null, source, map);
}
