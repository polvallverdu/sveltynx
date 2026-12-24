import remapping, { type SourceMapInput } from "@jridgewell/remapping";
import MagicString from "magic-string";
import { type AST, parse } from "svelte/compiler";
import { RULES, type Rule } from "./element-rules.js";

/** Where an app gets them from. */
const SOURCE = "@sveltynx/kit/components";
const PROPS = "@sveltynx/kit/element-props";

interface Node {
	type: string;
	start: number;
	end: number;
	[key: string]: unknown;
}

function visit(node: unknown, found: (node: Node) => void): void {
	if (Array.isArray(node)) for (const child of node) visit(child, found);
	else if (node && typeof node === "object") {
		if (typeof (node as Node).type === "string") found(node as Node);
		for (const [key, value] of Object.entries(node)) if (key !== "metadata") visit(value, found);
	}
}

/** The names that a file has for these components: `View`, or `Box` of `{ View as Box }`. */
function imported(ast: AST.Root): Map<string, Rule> {
	const names = new Map<string, Rule>();
	for (const script of [ast.module, ast.instance]) {
		for (const statement of (script?.content.body ?? []) as unknown as Node[]) {
			if (statement.type !== "ImportDeclaration" || statement.importKind === "type") continue;
			if ((statement.source as { value?: unknown }).value !== SOURCE) continue;
			for (const one of statement.specifiers as (Node & {
				imported?: { name?: string };
				local: { name: string };
			})[]) {
				const name = one.imported?.name ?? "";
				if (Object.hasOwn(RULES, name)) names.set(one.local.name, RULES[name] as Rule);
			}
		}
	}
	return names;
}

/** Names that a snippet, an `{#each}` or a `{@const}` gives to something else. */
function shadowed(ast: AST.Root): Set<string> {
	const names = new Set<string>();
	const add = (pattern: unknown) =>
		visit(pattern, (node) => void (node.type === "Identifier" && names.add(node.name as string)));
	visit(ast.fragment, (node) => {
		if (node.type === "EachBlock") add(node.context);
		else if (node.type === "SnippetBlock") add(node.parameters);
		else if (node.type === "AwaitBlock") add([node.value, node.error]);
		else if (node.type === "ConstTag")
			add(
				(node.declaration as { declarations: { id: unknown }[] }).declarations.map(({ id }) => id),
			);
	});
	return names;
}

export interface Changed {
	code: string;
	map: SourceMapInput & object;
}

/** The map of two changes, the first of which made the source of the second. */
export const chain = (second: object, first: object): object =>
	remapping([second as SourceMapInput, first as SourceMapInput], () => null);

/**
 * Writes the element where a component has `View`, `Text`, `Image` or `ScrollView`: `<View>` becomes
 * `<view>`, and `maxLines` becomes `text-maxline`. A page has hundreds of them, and a component around
 * each is work that the phone can do without. It also lets the page's `<style>` reach them. Returns
 * null for a file that has none. `isNative` is for the engine
 * rather than a browser: on the desktop it has to be told how its scroll bars look.
 */
export function toElements(source: string, filename?: string, isNative = false): Changed | null {
	if (!source.includes(SOURCE)) return null;
	const ast: AST.Root = parse(source, { modern: true, filename });
	const names = imported(ast);
	if (!names.size) return null;
	const others = shadowed(ast);
	const code = new MagicString(source);
	const imports = new Set<string>();
	let isChanged = false;

	visit(ast.fragment, (node) => {
		if (node.type !== "Component") return;
		const name = node.name as string;
		const rule = others.has(name) ? undefined : names.get(name);
		if (rule) isChanged = replace(node, name, rule) || isChanged;
	});
	if (!isChanged) return null;

	if (imports.size) {
		const script = (ast.instance ?? ast.module) as unknown as { content: Node };
		code.appendLeft(script.content.start, `\n\t${[...imports].join("\n\t")}\n`);
	}
	return {
		code: code.toString(),
		map: code.generateMap({ source: filename, hires: true }) as unknown as Changed["map"],
	};

	function replace(node: Node, name: string, { tag, names, defaults }: Rule): boolean {
		const attributes = node.attributes as Node[];
		const { nodes } = node.fragment as { nodes: Node[] };
		// Children that come as a prop. An element has only the ones between its tags.
		if (
			attributes.some((one) => one.type === "Attribute" && one.name === "children") ||
			nodes.some(
				(one) =>
					one.type === "SnippetBlock" && (one.expression as { name: string }).name === "children",
			)
		) {
			return false;
		}
		const open = node.start + 1;
		code.update(open, open + name.length, tag);
		const close = source.lastIndexOf("</", node.end - 1);
		if (close > open && source.slice(close + 2, node.end - 1).trim() === name) {
			code.update(close + 2, close + 2 + name.length, tag);
		} else if (source.slice(node.end - 2, node.end) === "/>") {
			// Svelte warns about an element of HTML's kind that closes itself.
			code.update(node.end - 2, node.end, `></${tag}>`);
		}

		const given = new Set(attributes.map((one) => one.type === "Attribute" && one.name));
		// Before the others, so that what a spread has comes after them.
		for (const [prop, value] of Object.entries(defaults)) {
			if (!given.has(prop)) {
				code.appendLeft(open + name.length, ` ${names[prop] ?? prop}="${value}"`);
			}
		}
		if (isNative && tag === "scroll-view") {
			imports.add('import { device as __device } from "sveltynx/device";');
			const bar = given.has("showsScrollBar")
				? ""
				: ' scroll-bar-enable={__device.platform === "desktop" || undefined}';
			code.appendLeft(
				open + name.length,
				`${bar} scroll-bar-auto-hide={__device.scrollbarAutoHide}`,
			);
		}
		for (const one of attributes) {
			if (one.type === "SpreadAttribute") {
				imports.add(`import { elementProps as __elementProps } from "${PROPS}";`);
				const { start, end } = one.expression as Node;
				code.appendLeft(start, `__elementProps("${tag}", `);
				code.appendRight(end, ")");
				continue;
			}
			if (one.type !== "Attribute") continue;
			const prop = one.name as string;
			// `--color` on a component sets a variable for what is in it.
			const to = prop.startsWith("--") ? `style:${prop}` : names[prop];
			const value = (Array.isArray(one.value) ? undefined : one.value) as
				| { expression?: Node }
				| undefined;
			if (defaults[prop] && value?.expression) {
				const { start, end } = value.expression;
				const text = `${to ?? prop}={(${source.slice(start, end)}) ?? "${defaults[prop]}"}`;
				code.update(one.start, one.end, text);
				continue;
			}
			if (!to) continue;
			if (source[one.start] === "{") code.appendLeft(one.start, `${to}=`);
			else code.update(one.start, one.start + prop.length, to);
		}
		return true;
	}
}
