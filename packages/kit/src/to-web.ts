import MagicString, { type SourceMap } from "magic-string";
import { type AST, parse } from "svelte/compiler";
import { isLynxElement, WEB_ELEMENTS } from "sveltynx/elements";
import { chain, toElements } from "sveltynx/internal/to-elements";
import { readEvent } from "./web-props.js";

/** Tags that mean the same component could be plain HTML or SVG, so they don't make it a Lynx one. */
const SHARED_WITH_HTML = new Set(["svg", "image"]);

/** HTML the phone knows too. It stays HTML here, so links, forms and fields work as anywhere. */
const HTML: Readonly<Record<string, string>> = {
	a: "data-sveltynx-box",
	button: "data-sveltynx-box",
	form: "data-sveltynx-box",
	input: "data-sveltynx-field",
	textarea: "data-sveltynx-field",
};

/** `onlongpress`, and Lynx's other ways to name it. */
const LONG_PRESS = /^on(capture-)?(bind|catch)?longpress$/;

interface Visited {
	type?: string;
	[key: string]: unknown;
}

function walk(
	node: unknown,
	visit: (node: Visited, parents: Visited[]) => void,
	parents: Visited[] = [],
): void {
	if (Array.isArray(node)) {
		for (const child of node) walk(child, visit, parents);
		return;
	}
	if (!node || typeof node !== "object") return;
	const current = node as Visited;
	if (typeof current.type === "string") visit(current, parents);
	for (const [key, value] of Object.entries(current)) {
		if (key !== "parent" && key !== "metadata" && value && typeof value === "object") {
			walk(value, visit, typeof current.type === "string" ? [...parents, current] : parents);
		}
	}
}

const insideSvg = (parents: Visited[]) =>
	parents.some((parent) => parent.type === "RegularElement" && parent.name === "svg");

/**
 * Turns a component written with Lynx's elements into one a browser draws: `<view>` becomes
 * `<x-view>`, `ontap` becomes `onclick`, and selectors in `<style>` follow. Svelte then compiles it
 * as any component, so it renders on the server and hydrates. Returns null for other components.
 */
export function toWeb(written: string, filename?: string): { code: string; map: SourceMap } | null {
	const changed = toElements(written, filename);
	const source = changed?.code ?? written;
	const ast: AST.Root = parse(source, { modern: true, filename });
	const elements: AST.RegularElement[] = [];
	let isLynx = changed !== null;
	let hasTaps = false;
	let hasSpread = false;
	let hasHolds = false;
	walk(ast.fragment, (node, parents) => {
		if (node.type !== "RegularElement" || insideSvg(parents)) return;
		const element = node as unknown as AST.RegularElement;
		if (!isLynxElement(element.name) && !Object.hasOwn(HTML, element.name)) return;
		elements.push(element);
		isLynx ||=
			(isLynxElement(element.name) && !SHARED_WITH_HTML.has(element.name)) ||
			element.attributes.some(
				(attribute) =>
					"name" in attribute && (attribute.name === "ontap" || attribute.name === "onlongpress"),
			);
	});
	if (!isLynx) return null;

	const code = new MagicString(source);
	const webName = (name: string) => (isLynxElement(name) ? WEB_ELEMENTS[name] : name);

	const updateSpread = (element: AST.RegularElement, extra: string) => {
		for (const attribute of element.attributes) {
			if (attribute.type !== "SpreadAttribute") continue;
			hasSpread = true;
			const { start, end } = attribute.expression as unknown as { start: number; end: number };
			code.appendLeft(start, "__webProps(");
			code.appendRight(end, `${extra})`);
		}
	};

	for (const element of elements) {
		const open = element.start + 1;
		const hold = holdMark(source, element);
		if (hold) {
			hasHolds = true;
			code.appendLeft(open + element.name.length, hold);
		}
		const mark = HTML[element.name];
		if (mark) {
			code.appendLeft(open + element.name.length, ` ${mark}`);
			for (const attribute of element.attributes) {
				if (attribute.type === "Attribute" && attribute.name.startsWith("on")) {
					updateEvent(code, source, attribute, true, element.attributes);
				}
			}
			updateSpread(element, ", {}, true");
			continue;
		}
		code.update(open, open + element.name.length, webName(element.name));
		const close = source.lastIndexOf("</", element.end - 1);
		if (
			close > open &&
			new RegExp(`^</${element.name}\\s*>$`).test(source.slice(close, element.end))
		) {
			code.update(close + 2, close + 2 + element.name.length, webName(element.name));
		}
		for (const attribute of element.attributes) {
			if (attribute.type === "Attribute" && attribute.name.startsWith("on")) {
				updateEvent(code, source, attribute);
			}
		}
		if (element.name === "image") updateAlt(code, source, element);
		const names = new Set(
			element.attributes.map((attribute) => ("name" in attribute ? attribute.name : "")),
		);
		const spread = element.attributes.some(({ type }) => type === "SpreadAttribute");
		if (spread) {
			hasTaps = true;
			const role = names.has("role") ? "" : 'role: "button", ';
			const tabindex = names.has("tabindex") ? "" : "tabindex: 0, ";
			updateSpread(element, `, { ${role}${tabindex}"data-sveltynx-tap": "" }`);
		}
		// A tap needs no keyboard on a phone, but a website's visitor may have nothing else.
		if (names.has("ontap") || names.has("oncatchtap")) {
			hasTaps = true;
			const role = names.has("role") ? "" : ' role="button"';
			const tabindex = names.has("tabindex") ? "" : ' tabindex="0"';
			// `keyboard.ts` has the key handler Svelte would ask for.
			code.appendLeft(element.start, "<!-- svelte-ignore a11y_click_events_have_key_events -->");
			code.appendLeft(open + element.name.length, `${role}${tabindex} data-sveltynx-tap`);
		}
	}

	if (ast.css) {
		walk(ast.css.children, (node) => {
			if (node.type !== "TypeSelector" || !isLynxElement(node.name as string)) return;
			code.update(node.start as number, node.end as number, webName(node.name as string));
		});
	}

	// Each component brings the browser elements it needs, so an app has nothing to import.
	const modules = new Set(["styles"]);
	if (hasTaps) modules.add("keyboard");
	if (hasHolds || hasSpread) modules.add("long-press");
	for (const { name } of elements) if (!HTML[name]) modules.add(`elements/${name}`);
	const imports = [...modules].map((name) => `import "@sveltynx/kit/${name}";`);
	if (hasSpread) imports.push('import { webProps as __webProps } from "@sveltynx/kit/web-props";');
	const setup = `\n${imports.map((line) => `\t${line}\n`).join("")}`;
	const script = ast.instance;
	if (script) {
		code.appendLeft((script.content as unknown as { start: number }).start, setup);
	} else {
		code.prepend(`<script>${setup}</script>\n`);
	}

	const map = code.generateMap({ source: filename, hires: true });
	return {
		code: code.toString(),
		map: changed ? (chain(map, changed.map) as SourceMap) : map,
	};
}

/** The code of what an attribute such as `ontap` is given, or of the name itself in `{ontap}`. */
function handlerOf(attribute: AST.Attribute) {
	const value = Array.isArray(attribute.value) ? attribute.value[0] : attribute.value;
	return value !== true && value?.type === "ExpressionTag" ? value.expression : undefined;
}

/** What marks an element that listens to a long press, for `long-press.ts`. */
function holdMark(source: string, { attributes }: AST.RegularElement): string | undefined {
	const handlers = attributes.flatMap((one) => {
		const isHold = one.type === "Attribute" && LONG_PRESS.test(one.name);
		return (isHold && handlerOf(one)) || [];
	});
	if (!handlers.length) return;
	const name = " data-sveltynx-hold";
	if (handlers.some(({ type }) => type.endsWith("FunctionExpression"))) return name;
	// Without a handler, the element must not keep the tap from what is around it.
	const written = handlers.map((handler) => {
		const { start, end } = handler as unknown as { start: number; end: number };
		return `(${source.slice(start, end)})`;
	});
	return `${name}={${written.join(" || ")} ? "" : undefined}`;
}

/** The browser's picture is inside an element of its own, which a screen reader knows by these. */
function updateAlt(code: MagicString, source: string, { attributes }: AST.RegularElement): void {
	const alt = attributes.find(
		(one): one is AST.Attribute => one.type === "Attribute" && one.name === "alt",
	);
	if (!alt || alt.value === true) return;
	const one = Array.isArray(alt.value) && alt.value.length > 1 ? undefined : [alt.value].flat()[0];
	let words: string;
	if (one?.type === "Text") words = JSON.stringify(one.data);
	else if (one?.type === "ExpressionTag") {
		const { start, end } = one.expression as unknown as { start: number; end: number };
		words = `(${source.slice(start, end)})`;
	} else words = `\`${source.slice(alt.start + 5, alt.end - 1).replace(/\{/g, "${")}\``;
	const has = (name: string) => attributes.some((one) => "name" in one && one.name === name);
	const label = has("aria-label") ? "" : `aria-label={${words} || undefined}`;
	const role = has("role") ? "" : ` role={${words} ? "img" : undefined}`;
	code.update(alt.start, alt.end, `${label}${role}` || "data-alt");
}

function updateEvent(
	code: MagicString,
	source: string,
	attribute: AST.Attribute,
	isHtml = false,
	others: AST.RegularElement["attributes"] = [],
): void {
	const { name, stops, webName } = readEvent(attribute.name, isHtml);
	const expression = handlerOf(attribute);
	if (!expression) return;

	const { start, end } = expression as unknown as { start: number; end: number };
	const handler = source.slice(start, end);
	const isShorthand = source[attribute.start] === "{";

	if (name === "confirm") {
		// The phone's keyboard has a key for it, and a computer's has enter. The field may listen to the
		// keys itself, and an element cannot have one attribute twice.
		const isTaken = others.some((one) => "name" in one && one.name === "onkeydown");
		code.update(
			attribute.start,
			attribute.end,
			`onkeydown${isTaken ? "capture" : ""}={(event) => { if (event.key === "Enter" && !event.isComposing) (${handler})?.(event); }}`,
		);
	} else if (stops) {
		code.update(
			attribute.start,
			attribute.end,
			`${webName}={(event) => { event.stopPropagation(); (${handler})?.(event); }}`,
		);
	} else if (isShorthand) {
		code.update(attribute.start, attribute.end, `${webName}={${handler}}`);
	} else {
		code.update(attribute.start, attribute.start + attribute.name.length, webName);
	}
}
