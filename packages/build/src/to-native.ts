import MagicString from "magic-string";
import { type AST, parse } from "svelte/compiler";

interface Span {
	start: number;
	end: number;
}
interface Node extends Span {
	type: string;
	[key: string]: unknown;
}

function visit(node: unknown, found: (node: Node) => void): void {
	if (Array.isArray(node)) for (const child of node) visit(child, found);
	else if (node && typeof node === "object") {
		if (typeof (node as Node).type === "string") found(node as Node);
		for (const [key, value] of Object.entries(node)) if (key !== "metadata") visit(value, found);
	}
}

/**
 * Rewrites what Svelte's renderer API refuses, so the component a website uses compiles for the
 * phone: `bind:value` on a field, and `<svelte:head>`, which a screen does not have. `page` from
 * `$app/state` becomes the page of the component's own screen, as several are open at once. A text
 * that goes over several lines in the file is one on the screen, as in a browser: Lynx would keep the
 * end of each line, and the tabs after it.
 */
export function toNative(
	source: string,
	filename?: string,
	preserveWhitespace = false,
): { code: string; map?: object } {
	if (!/bind:|<svelte:head|\$app\/state|[^\s>}][ \t]*\n\s*[^\s<]/.test(source))
		return { code: source };
	const ast: AST.Root = parse(source, { modern: true, filename });
	const code = new MagicString(source);
	const text = ({ start, end }: Span) => source.slice(start, end);

	const keepsSpace = ast.options?.preserveWhitespace ?? preserveWhitespace;
	visit(ast.fragment, (node) => {
		if (node.type === "Fragment" && !keepsSpace) {
			for (const child of node.nodes as Node[]) {
				if (child.type !== "Text") continue;
				for (const { 0: space, index } of text(child).matchAll(/[ \t]*\r?\n\s*/g)) {
					const start = child.start + index;
					code.update(start, start + space.length, " ");
				}
			}
		}
		if (node.type === "SvelteHead") code.remove(node.start, node.end);
		if (node.type === "RegularElement" && (node.name === "input" || node.name === "textarea")) {
			bindValue(node as unknown as AST.RegularElement);
		}
	});

	function bindValue(element: AST.RegularElement): void {
		const bind = element.attributes.find(
			(attribute): attribute is AST.BindDirective =>
				attribute.type === "BindDirective" && attribute.name !== "this",
		);
		if (!bind) return;
		if (bind.name !== "value") {
			throw new Error(
				`bind:${bind.name} does not work on <${element.name}>, because the phone has only text fields. Use the Checkbox or Switch component (${filename}:${source.slice(0, bind.start).split("\n").length})`,
			);
		}
		const named = (name: string) =>
			element.attributes.find(
				(attribute): attribute is AST.Attribute =>
					attribute.type === "Attribute" && attribute.name === name,
			);
		const type = named("type")?.value;
		const isNumber =
			Array.isArray(type) && type[0]?.type === "Text" && ["number", "range"].includes(type[0].data);
		const typed = isNumber
			? `(event.currentTarget.value === "" ? null : Number(event.currentTarget.value))`
			: "event.currentTarget.value";
		const { expression } = bind as unknown as { expression: Node & { expressions?: Node[] } };
		const pair = expression.type === "SequenceExpression" ? expression.expressions : undefined;
		const value = pair ? `(${text(pair[0] as Node)})()` : text(expression);
		const set = pair ? `(${text(pair[1] as Node)})(__typed)` : `${text(expression)} = __typed`;

		const listener = named("oninput");
		let then = "";
		if (listener) {
			const expression = (Array.isArray(listener.value) ? listener.value[0] : listener.value) as
				| { expression?: Node }
				| true
				| undefined;
			if (expression && expression !== true && expression.expression) {
				then = ` (${text(expression.expression)})?.(event);`;
			}
			code.remove(listener.start, listener.end);
		}
		// The page may have made another value of it, which Svelte does not see: it is the one from before.
		code.update(
			bind.start,
			bind.end,
			`value={${value}} oninput={(event) => { const __typed = ${typed}; ${set};${then} if (!Object.is(${value}, __typed)) event.write(${value}); }}`,
		);
	}

	const script = ast.instance?.content as unknown as { body: Node[] } | undefined;
	for (const statement of script?.body ?? []) {
		if (statement.type !== "ImportDeclaration") continue;
		if ((statement.source as { value?: unknown }).value !== "$app/state") continue;
		for (const specifier of statement.specifiers as (Node & {
			imported: { name: string };
			local: { name: string };
		})[]) {
			if (specifier.imported?.name !== "page") continue;
			code.update(specifier.start, specifier.end, "screenPage as __screenPage");
			code.appendLeft(statement.end, ` const ${specifier.local.name} = __screenPage();`);
		}
	}
	return { code: code.toString(), map: code.generateMap({ source: filename, hires: true }) };
}
