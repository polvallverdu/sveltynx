import { type AnyNode, type ObjectPattern, parse, type VariableDeclarator } from "acorn";
import { GLOBALS } from "sveltynx/globals";

interface LoaderContext {
	callback(error: Error | null, code?: string, map?: unknown): void;
}

/**
 * Rewrites two things Lynx's engine cannot read, each of which stops the whole bundle:
 * - `0n` becomes `BigInt("0")`, as its bytecode cannot hold a BigInt. tailwind-variants has some.
 * - `\\-` in a regular expression with the `u` flag becomes `\\x2d`. Svelte has one in development.
 *
 * And `const { crypto } = globalThis` becomes `= { crypto: globalThis.crypto }`, which is how the
 * bundler sees that it has to add the global. Zero has one. A global that is looked up by its name,
 * as in `getGlobal("WebSocket")` or `Reflect.get(globalThis, "crypto")`, is put on `globalThis`.
 */
export default function engineLoader(this: LoaderContext, source: string, map?: unknown): void {
	if (!/\dn\b|\\-.*\/[a-z]*u|\}\s*=\s*globalThis\b/.test(source) && !NAMED.test(source)) {
		this.callback(null, source, map);
		return;
	}
	const found: { start: number; end: number; code: string }[] = [];
	const named = new Set<string>();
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
				if (type === "VariableDeclarator") {
					const { id, init } = node as VariableDeclarator;
					if (init?.type === "Identifier" && init.name === "globalThis") {
						const names = id.type === "ObjectPattern" ? id.properties.map(nameOf) : [];
						if (names.length && names.every(Boolean)) {
							const fields = names.map((name) => `${name}: globalThis.${name}`).join(", ");
							found.push({ start: init.start, end: init.end, code: `{ ${fields} }` });
						}
					}
				}
				for (const name of namesIn(node as AnyNode, source)) named.add(name);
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
	// On the first line, so that the source map stays right.
	const added = [...named].map(
		(name) =>
			`Object.defineProperty(globalThis, "${name}", { value: globalThis.${name}, configurable: true, writable: true });`,
	);
	this.callback(null, added.join(" ") + source, map);
}

const NAMED = new RegExp(`["'](${Object.keys(GLOBALS).join("|")})["']`);

/** The globals that a call or an `in` looks up by name. */
function namesIn(node: AnyNode, source: string): string[] {
	const isGlobalThis = (item: AnyNode) => item.type === "Identifier" && item.name === "globalThis";
	let names: AnyNode[] = [];
	if (node.type === "CallExpression") {
		const callee = source.slice(node.callee.start, node.callee.end);
		// Whoever defines a global does not look it up. Our own `crypto` does so, and would ask for itself.
		const isLookup =
			!/\b(?:defineProperty|Reflect\.set)$/.test(callee) &&
			(/global/i.test(callee) || node.arguments.some(isGlobalThis));
		if (isLookup) names = node.arguments;
	} else if (node.type === "BinaryExpression" && node.operator === "in") {
		if (isGlobalThis(node.right)) names = [node.left];
	} else if (node.type === "MemberExpression" && node.computed && isGlobalThis(node.object)) {
		names = [node.property];
	}
	return names.flatMap((item) =>
		item.type === "Literal" && typeof item.value === "string" && Object.hasOwn(GLOBALS, item.value)
			? [item.value]
			: [],
	);
}

/** The name that `{ name }` or `{ name: other }` reads. */
const nameOf = (property: ObjectPattern["properties"][number]): string | undefined =>
	property.type === "Property" && !property.computed && property.key.type === "Identifier"
		? property.key.name
		: undefined;
