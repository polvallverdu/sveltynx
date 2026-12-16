import { createRenderer } from "svelte/renderer";
import { parseEvent } from "./events.js";
import { LynxNode } from "./node.js";
import type { NativeElement } from "./papi.js";

/** The page's unique id, which Lynx's create functions take to know where an element belongs. */
let pageId = 0;

/** Keeps every element on the page alive, since the engine only has weak references to them. */
let root: LynxNode;

export function setPage(page: NativeElement): LynxNode {
	pageId = __GetElementUniqueID(page);
	root = new LynxNode("element", "page", page);
	return root;
}

let flushQueued = false;

/** Draws every change made in this turn at once. A flush lays the page out, so one is enough. */
function scheduleFlush(): void {
	if (flushQueued) return;
	flushQueued = true;
	queueMicrotask(() => {
		flushQueued = false;
		__FlushElementTree();
	});
}

function createNative(tag: string): NativeElement {
	switch (tag) {
		case "view":
			return __CreateView(pageId);
		case "text":
			return __CreateText(pageId);
		case "image":
			return __CreateImage(pageId);
		case "scroll-view":
			return __CreateScrollView(pageId);
		default:
			return __CreateElement(tag, pageId);
	}
}

/** The engine's element. Svelte only sets attributes and events on elements, which have one. */
function nativeOf(node: LynxNode): NativeElement {
	if (!node.native) throw new Error(`A ${node.type} has no native element`);
	return node.native;
}

function setAttribute(element: LynxNode, name: string, value: unknown): void {
	const native = nativeOf(element);
	element.attributes ??= new Map();
	if (value == null) element.attributes.delete(name);
	else element.attributes.set(name, value);

	if (name === "class") __SetClasses(native, value == null ? "" : String(value));
	else if (name === "style") __SetInlineStyles(native, value == null ? "" : String(value));
	else if (name === "id") __SetID(native, value == null ? null : String(value));
	else if (name.startsWith("data-")) __AddDataset(native, name.slice(5), value ?? null);
	else __SetAttribute(native, name, value ?? null);
	scheduleFlush();
}

function detach(node: LynxNode): void {
	const parent = node.parent?.native;
	if (parent && node.native) __RemoveElement(parent, node.native);
	node.unlink();
}

function insert(parent: LynxNode, node: LynxNode, anchor: LynxNode | null): void {
	if (node.type === "fragment") {
		while (node.first) insert(parent, node.first, anchor);
		return;
	}
	if (
		node.type === "text" &&
		parent.type === "element" &&
		parent.value !== "text" &&
		node.value.trim()
	) {
		throw new Error(
			`Lynx draws text only inside <text>, but <${parent.value}> has the text "${node.value.trim()}". Wrap it: <text>${node.value.trim()}</text>`,
		);
	}
	detach(node);
	node.linkBefore(parent, anchor);
	if (parent.native && node.native) {
		__InsertElementBefore(parent.native, node.native, node.nextNative());
		scheduleFlush();
	}
}

function updateListener(element: LynxNode, source: string): void {
	const { type, name } = parseEvent(source);
	// The engine never frees an element whose listener leads back to it, and handlers usually do.
	const target = new WeakRef(element);
	// Lynx keeps one listener per event, where Svelte may add several (a spread and an attribute).
	__AddEvent(
		nativeOf(element),
		type,
		name,
		element.listeners?.get(source)?.size
			? {
					type: "worklet",
					value: (event) => {
						const handlers = target.deref()?.listeners?.get(source) ?? [];
						for (const handler of [...handlers]) handler(event);
					},
				}
			: undefined,
	);
}

type Nodes = Record<"fragment" | "element" | "text" | "comment", LynxNode>;

const renderer = createRenderer<Nodes>({
	createFragment: () => new LynxNode("fragment", ""),
	createElement: (name) => new LynxNode("element", name, createNative(name)),
	createText: (data) => new LynxNode("text", data, __CreateRawText(data)),
	createComment: (data) => new LynxNode("comment", data),

	getNodeType: (node) => node.type,
	getText: (node) => node.value,
	setText(node, text) {
		if (node.value === text) return;
		node.value = text;
		if (node.native) {
			__SetAttribute(node.native, "text", text);
			scheduleFlush();
		}
	},

	getAttribute: (element, name) => (element.attributes?.get(name) as string) ?? null,
	hasAttribute: (element, name) => element.attributes?.has(name) ?? false,
	setAttribute,
	removeAttribute: (element, name) => setAttribute(element, name, null),

	getFirstChild: (node) => node.first,
	getLastChild: (node) => node.last,
	getNextSibling: (node) => node.next,
	getParent: (node) => node.parent,

	insert,
	remove(node) {
		detach(node);
		scheduleFlush();
	},

	addEventListener(element, source, handler) {
		element.listeners ??= new Map();
		const handlers = element.listeners.get(source) ?? new Set();
		element.listeners.set(source, handlers);
		handlers.add(handler as (event: unknown) => void);
		updateListener(element, source);
	},
	removeEventListener(element, source, handler) {
		element.listeners?.get(source)?.delete(handler as (event: unknown) => void);
		updateListener(element, source);
	},
});

export default renderer;
