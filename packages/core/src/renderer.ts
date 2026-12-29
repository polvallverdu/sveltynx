import { createRenderer } from "svelte/renderer";
import { hasDefault, isDisabled, runDefault } from "./defaults.js";
import { DesktopOverlays, intersect, type Rect } from "./desktop-overlays.js";
import { draw } from "./draw.js";
import { parseEvent } from "./events.js";
import { type ListRows, type LynxEventObject, LynxNode } from "./node.js";
import type { NativeElement } from "./papi.js";
import { onShellProps, startProps } from "./shell.js";

/** The page's unique id, which Lynx's create functions take to know where an element belongs. */
let pageId = 0;

/** Keeps every element on the page alive, since the engine only has weak references to them. */
let root: LynxNode;
let desktopOverlays: DesktopOverlays | undefined;

onShellProps((props) => {
	if (props.desktopViewport) desktopOverlays?.afterLayout();
});

export function setPage(page: NativeElement): LynxNode {
	pageId = __GetElementUniqueID(page);
	root = new LynxNode("element", "page", page);
	const controls = startProps().desktopElements;
	desktopOverlays = controls?.length
		? new DesktopOverlays(new Set(controls), root, trackDesktopViewport)
		: undefined;
	return root;
}

/** The element on the page with this number, as the phone's half calls it. */
export function findElement(id: number, node: LynxNode | null = root): LynxNode | null {
	if (node?.native && __GetElementUniqueID(node.native) === id) return node;
	for (let child = node?.first; child; child = child.next) {
		const found = findElement(id, child);
		if (found) return found;
	}
	return null;
}

/** The visible bounds of a desktop element in the window's content coordinates. */
export async function desktopElementFrame(id: number): Promise<Rect | null> {
	const node = findElement(id);
	if (!node) return null;
	try {
		if (startProps().desktopElements?.includes(node.data)) {
			// The scroll handler queues an overlay update before dispatching the app's event.
			await Promise.resolve();
			const frame = (await node.invoke("getRenderedFrame")) as Rect | null;
			return frame && frame.width > 0 && frame.height > 0 ? frame : null;
		}
		const viewports = [];
		for (let parent = node.parent; parent; parent = parent.parent) {
			if (parent.data === "list" || parent.data === "scroll-view")
				viewports.push(parent.invoke("boundingClientRect") as Promise<Rect>);
		}
		const [frame, ...clips] = await Promise.all([
			node.invoke("boundingClientRect") as Promise<Rect>,
			...viewports,
		]);
		if (!frame || !node.parent) return null;
		const visible = clips.reduce((bounds, clip) => intersect(bounds, clip), frame);
		return visible.width > 0 && visible.height > 0 ? visible : null;
	} catch {
		return null;
	}
}

let flushQueued = false;

/** Draws every change made in this turn at once. A flush lays the page out, so one is enough. */
function scheduleFlush(): void {
	if (flushQueued) return;
	flushQueued = true;
	queueMicrotask(() => {
		flushQueued = false;
		flush();
	});
}

/** Fields made since the last flush. The phone has no view for them yet to set a value on. */
const newFields = new Set<LynxNode>();
/** Fields whose view holds something else than what Svelte set. */
const staleFields = new Set<LynxNode>();

export function flush(): void {
	if (!draw(flush)) return;
	const made = [...newFields];
	newFields.clear();
	// A call into the engine runs the promises that wait, so Svelte can change more and flush again
	// inside this one. Each field is out of the list before its call, or that flush would start over.
	for (const field of staleFields) {
		staleFields.delete(field);
		if (field.parent) void field.invoke("setValue", { value: field.value }).catch(() => {});
	}
	for (const field of made) {
		if ((field.attributes?.get("autofocus") ?? false) !== false) field.focus();
	}
	desktopOverlays?.afterLayout();
	onFlush?.();
}

let onFlush: (() => void) | undefined;
/** Runs after each update, when the phone has its views. */
export function setFlushListener(listener: () => void): void {
	onFlush = listener;
}

/** An input that only holds a value for its form. */
const isHidden = (node: LynxNode) =>
	node.data === "input" && ["hidden", "file"].includes(String(node.attributes?.get("type")));

const isField = (node: LynxNode) => node.data === "input" || node.data === "textarea";

const toText = (value: unknown) => (value == null ? "" : String(value));

export function setValue(field: LynxNode, value: string): void {
	field.initial ??= value;
	// The user typed it, so the view has it already. Setting it again would move the cursor.
	if (field.value === value) return;
	field.value = value;
	if (newFields.has(field)) __SetAttribute(nativeOf(field), "default-value", value);
	else staleFields.add(field);
	scheduleFlush();
}

function createNative(tag: string): NativeElement {
	switch (tag) {
		// These look like a view, and `defaults.ts` has what else they do.
		case "a":
		case "button":
		case "form":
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

/** A list draws only the rows in sight, and asks for them in the middle of a scroll. */
function createList(): LynxNode {
	let target: WeakRef<LynxNode>;
	const items = new Map<number, LynxNode>();
	const native = __CreateList(
		pageId,
		(list, listID, index, operationID, reuse) => {
			const item = target.deref()?.rows?.draw(index);
			if (!item) return -1;
			const native = nativeOf(item);
			const sign = __GetElementUniqueID(native);
			items.set(sign, item);
			desktopOverlays?.listRow(item, true);
			const itemKey = item.attributes?.get("item-key");
			__FlushElementTree(native, {
				triggerLayout: true,
				operationID,
				elementID: sign,
				listID,
				...(reuse && { listReuseNotification: { listElement: list, itemKey } }),
			});
			return sign;
		},
		(_, __, sign) => {
			const item = items.get(sign);
			if (item) {
				target.deref()?.rows?.release(item);
				if (desktopOverlays) {
					desktopOverlays.listRow(item, false);
					scheduleFlush();
				}
			}
		},
	);
	const node = new LynxNode("element", "list", native);
	target = new WeakRef(node);
	return node;
}

/** The engine's element. Svelte only sets attributes and events on elements, which have one. */
function nativeOf(node: LynxNode): NativeElement {
	if (!node.native) throw new Error(`A ${node.type} has no native element`);
	return node.native;
}

/** On a TV a remote moves the focus, to anything that takes a tap, and a ring shows where it is. */
const isTV = () => startProps().isTV === true;
/** Our own elements: the phone's half reads `role` and `aria-*` there itself. */
const SEMANTIC = new Set(["view", "text", "a", "button", "form"]);
/** What they are to a screen reader, unless the page says otherwise. */
const ROLES: Record<string, string> = { a: "link", button: "button" };
/** The names a screen reader's attributes have on the web, and Lynx's. */
const ACCESSIBILITY: Record<string, string> = {
	"aria-label": "accessibility-label",
	"aria-roledescription": "accessibility-role-description",
	"aria-valuetext": "accessibility-value",
};
/** What the keyboard's enter key says. Without one it would not send the form. */
const ENTER = "confirm-type";
/** Attributes for which an empty text is a value. For the rest it means the attribute is there. */
const TEXT = new Set(["src", "placeholder", "default-value", "value", "content", "name", "href"]);

/** Where a picture whose address starts with `/` is: on the app's own server. The router sets it. */
let imageBase = "";
export function setImageBase(url: string): void {
	imageBase = url;
}

/** Lynx's `type` picks the keyboard only. Its `number` has no decimal point, and its `digit` does. */
const KEYBOARDS: Record<string, string> = {
	decimal: "digit",
	numeric: "number",
	tel: "tel",
	email: "email",
};
function keyboardOf(input: LynxNode): unknown {
	const type = input.attributes?.get("type");
	if (type === "password") return type;
	const mode = KEYBOARDS[String(input.attributes?.get("inputmode"))];
	return mode ?? (type === "number" ? "digit" : (type ?? null));
}

/**
 * An element's own styles. Lynx sizes a text for its `text-maxline`, but Android draws the lines
 * after it too, over what is below, unless the text ends in three dots. The website does that.
 */
function stylesOf(element: LynxNode): string {
	const styles = String(element.attributes?.get("style") ?? "");
	const isCut = element.data === "text" && element.attributes?.has("text-maxline");
	return isCut ? `text-overflow: ellipsis; ${styles}` : styles;
}

const written = (styles: string, property: string) => {
	const value = new RegExp(`(?:^|;)\\s*${property}\\s*:\\s*([^;]+)`).exec(styles)?.[1]?.trim();
	return !value || value === "none" ? null : value;
};

/**
 * What has a name is a stacking context on the web, so what has a `z-index` in it moves along. The class
 * does that in the kit's `controls.css`.
 */
function setClasses(element: LynxNode): void {
	const classes = String(element.attributes?.get("class") ?? "");
	__SetClasses(
		nativeOf(element),
		element.transitionName ? `sveltynx-named ${classes}`.trim() : classes,
	);
	// On a TV the phone's half draws a ring around what has the focus, unless the app shows it itself.
	if (isTV() && isPressable(element) && !element.attributes?.has("focus-ring"))
		__SetAttribute(nativeOf(element), "focus-ring", !OWN_FOCUS.test(classes));
}

/** Tailwind's `focus:` and `focus-visible:` variants, also after another one such as `dark:`. */
const OWN_FOCUS = /(?:^|\s)(?:[\w-]+:)*focus(?:-visible)?:/;

const isPressable = (element: LynxNode) =>
	element.data === "a" ||
	element.data === "button" ||
	(element.data === "view" && Boolean(element.listeners?.get("tap")?.size));

/**
 * The name under which an element moves to its next place, and the class that says how. Lynx drops
 * what it does not know of a style, so the phone's half gets both on their own.
 */
function setTransition(element: LynxNode, styles: string): void {
	const name = written(styles, "view-transition-name");
	const how = written(styles, "view-transition-class");
	const native = nativeOf(element);
	if (name !== element.transitionName) {
		element.transitionName = name;
		// It needs a view of its own, where Lynx may draw it into the one around it.
		if (name) __SetAttribute(native, "flatten", false);
		__AddDataset(native, "view-transition-name", name);
		setClasses(element);
	}
	if (how !== element.transitionClass) {
		element.transitionClass = how;
		__AddDataset(native, "view-transition-class", how);
	}
}

function setAttribute(element: LynxNode, name: string, value: unknown): void {
	if (name === "rows" && element.data === "list") {
		element.rows = value as ListRows | null;
		return;
	}
	const native = nativeOf(element);
	element.attributes ??= new Map();
	if (value == null) element.attributes.delete(name);
	else element.attributes.set(name, value);
	// Svelte sets attributes after it inserts the element, so the overlays look again.
	if (name === "desktop-modal" || name === "desktop-modal-keep" || name === "desktop-inactive")
		desktopOverlays?.rescan();

	if (name === "src" && typeof value === "string" && /^\/(?!\/)/.test(value)) {
		__SetAttribute(native, name, imageBase + value);
	} else if (name === "value" && isField(element)) setValue(element, toText(value));
	else if (name === "files" && isField(element)) {
		// Only the form asks for them.
	} else if (name === "type" && isHidden(element)) {
		__SetInlineStyles(native, "display: none");
		__SetAttribute(native, "accessibility-elements-hidden", true);
	} else if ((name === "type" || name === "inputmode") && element.data === "input") {
		if (!isHidden(element)) __SetAttribute(native, "type", keyboardOf(element));
	} else if (name === "disabled" && isHidden(element)) {
		// Only the form asks for it. A screen reader would say that a field went off.
	} else if (name === "class") setClasses(element);
	else if (name === "style") {
		const styles = stylesOf(element);
		__SetInlineStyles(native, styles);
		setTransition(element, styles);
	} else if (name === "id") __SetID(native, value == null ? null : String(value));
	else if (name.startsWith("data-")) __AddDataset(native, name.slice(5), value ?? null);
	else if (SEMANTIC.has(element.data) && (name === "role" || name.startsWith("aria-"))) {
		// Lynx would draw it into the view around it, where a screen reader does not find it.
		__SetAttribute(native, "flatten", false);
		const usual = name === "role" ? ROLES[element.data] : undefined;
		__SetAttribute(
			native,
			name === "aria-label" ? "accessibility-label" : name,
			value ?? usual ?? null,
		);
	} else if (name === "alt") {
		// An empty one says that the picture adds nothing.
		__SetAttribute(native, "accessibility-label", value || null);
		__SetAttribute(native, "accessibility-element", Boolean(value));
	} else if (name === "role") {
		__SetAttribute(native, "accessibility-traits", value ?? null);
		__SetAttribute(native, "accessibility-element", value != null);
	} else if (name === "aria-checked" || name === "aria-selected") {
		__SetAttribute(native, "accessibility-value", String(value) === "true" ? "on" : "off");
	} else if (name === "autofocus" && SEMANTIC.has(element.data)) {
		// A button gets the focus from a remote or a keyboard, so it needs a view of its own.
		__SetAttribute(native, "flatten", false);
		__SetAttribute(native, name, value != null && value !== false);
	} else if (name === "enterkeyhint") {
		__SetAttribute(native, ENTER, value == null || value === "enter" ? "done" : value);
	} else if (name in ACCESSIBILITY) {
		__SetAttribute(native, ACCESSIBILITY[name] as string, value ?? null);
		__SetAttribute(native, "accessibility-element", true);
	} else __SetAttribute(native, name, value === "" && !TEXT.has(name) ? true : (value ?? null));
	if (name === "text-maxline" && element.data === "text")
		__SetInlineStyles(native, stylesOf(element));
	scheduleFlush();
}

/** A SwiftUI or a Jetpack Compose view. They draw their own words, so they get them as an attribute. */
const DRAWN = new Set(["native-swift-node", "native-compose-node"]);

function syncWords(parent: LynxNode | null): void {
	if (!parent || !DRAWN.has(parent.data) || !parent.native) return;
	let words = "";
	for (let node = parent.first; node; node = node.next)
		if (node.type === "text") words += node.data;
	__SetAttribute(parent.native, "text", words.replace(/\s+/g, " ").trim());
	scheduleFlush();
}

function detach(node: LynxNode): void {
	const owner = node.parent;
	const parent = owner?.native;
	if (parent && node.native) __RemoveElement(parent, node.native);
	node.unlink();
	desktopOverlays?.invalidateTree();
	if (node.type === "text") syncWords(owner);
}

function insert(parent: LynxNode, node: LynxNode, anchor: LynxNode | null): void {
	if (node.type === "fragment") {
		while (node.first) insert(parent, node.first, anchor);
		return;
	}
	if (
		node.type === "text" &&
		parent.type === "element" &&
		parent.data !== "text" &&
		!DRAWN.has(parent.data) &&
		node.data.trim()
	) {
		throw new Error(
			`Lynx draws text only inside <text>, but <${parent.data}> has the text "${node.data.trim()}". Wrap it: <Text>${node.data.trim()}</Text>`,
		);
	}
	detach(node);
	node.linkBefore(parent, anchor);
	if (parent.native && node.native) {
		__InsertElementBefore(parent.native, node.native, node.nextNative());
		scheduleFlush();
	}
	if (node.type === "text") syncWords(parent);
}

function updateListener(element: LynxNode, source: string): void {
	// A form has no such event on the phone. `submit()` calls its handlers.
	if (source === "submit") return;
	const { type, name } = parseEvent(source);
	// A remote reaches only what has a view of its own.
	if (isTV() && name === "tap" && element.data === "view") {
		__SetAttribute(nativeOf(element), "flatten", false);
		setClasses(element);
	}
	const isTracked = type === "bindEvent" && desktopOverlays?.tracks(element);
	const observeScroll = isTracked && name === "scroll";
	const observeListIdle = isTracked && name === "scrollstatechange" && element.data === "list";
	// The engine never frees an element whose listener leads back to it, and handlers usually do.
	const target = new WeakRef(element);
	// Lynx keeps one listener per event, where Svelte may add several (a spread and an attribute).
	__AddEvent(
		nativeOf(element),
		type,
		name,
		observeScroll ||
			observeListIdle ||
			element.listeners?.get(source)?.size ||
			hasDefault(element, source)
			? {
					type: "worklet",
					value: (event) => {
						const node = target.deref();
						if (!node) return;
						if (observeScroll) desktopOverlays?.scroll(node, event.detail);
						if (observeListIdle && event.detail?.state === 1) desktopOverlays?.listSettled(node);
						dispatch(node, source, event);
					},
				}
			: undefined,
	);
}

function trackDesktopViewport(node: LynxNode): void {
	const listen = (event: string) => {
		const authored = node.listeners?.get(`bind${event}`)?.size;
		updateListener(node, authored ? `bind${event}` : event);
	};
	listen("scroll");
	if (node.data !== "list") return;
	listen("scrollstatechange");
	if (!node.attributes?.has("scroll-event-throttle")) {
		__SetAttribute(
			nativeOf(node),
			"scroll-event-throttle",
			desktopOverlays?.tracks(node) ? 16 : null,
		);
		scheduleFlush();
	}
}

function dispatch(node: LynxNode, source: string, event: LynxEventObject): void {
	if (isDisabled(node)) return;
	event.preventDefault = () => {
		event.defaultPrevented = true;
	};
	if (isField(node)) {
		if (typeof event.detail?.value === "string" && event.type !== "selection") {
			node.value = event.detail.value;
		}
		// As on the web: `event.currentTarget.value`.
		event.currentTarget = node;
		// For what the build makes of `bind:value`.
		Object.assign(event, { write: (value: unknown) => setValue(node, toText(value)) });
	}
	for (const handler of [...(node.listeners?.get(source) ?? [])]) handler(event);
	if (!event.defaultPrevented && hasDefault(node, source)) runDefault(node, source);
}

function createElement(name: string): LynxNode {
	if (name === "list") return createList();
	const node = new LynxNode("element", name, createNative(name));
	if (isField(node)) {
		newFields.add(node);
		// Lynx on iOS reads this attribute as a packed ARGB number.
		const placeholderColor = startProps().platform === "ios" ? 0xff808080 : "#808080";
		__SetAttribute(nativeOf(node), "placeholder-color", placeholderColor);
		if (name === "input") __SetAttribute(nativeOf(node), ENTER, "done");
		// The value is needed for `FormData`, whether or not the page listens.
		updateListener(node, "input");
	}
	if (name in ROLES) setAttribute(node, "role", null);
	if (isTV() && name in ROLES) setClasses(node);
	for (const source of ["tap", "confirm", "blur"])
		if (hasDefault(node, source)) updateListener(node, source);
	return node;
}

type Nodes = Record<"fragment" | "element" | "text" | "comment", LynxNode>;

const renderer = createRenderer<Nodes>({
	createFragment: () => new LynxNode("fragment", ""),
	createElement,
	createText: (data) => new LynxNode("text", data, __CreateRawText(data)),
	createComment: (data) => new LynxNode("comment", data),

	getNodeType: (node) => node.type,
	getText: (node) => node.data,
	setText(node, text) {
		if (node.data === text) return;
		node.data = text;
		if (node.native) {
			__SetAttribute(node.native, "text", text);
			scheduleFlush();
		}
		syncWords(node.parent);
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
		handlers.add(handler as (event: LynxEventObject) => void);
		updateListener(element, source);
	},
	removeEventListener(element, source, handler) {
		element.listeners?.get(source)?.delete(handler as (event: LynxEventObject) => void);
		updateListener(element, source);
	},
});

export default renderer;
