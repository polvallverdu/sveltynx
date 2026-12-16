/** A stand-in for Lynx's main thread: the element functions, over plain objects. */
export interface FakeElement {
	tag: string;
	id: number;
	parent: FakeElement | null;
	children: FakeElement[];
	attributes: Record<string, unknown>;
	events: Record<string, { value: (event: unknown) => void }>;
}

let nextId = 1;
export const log: string[] = [];
export let flushes = 0;
export const resetLog = () => {
	log.length = 0;
	flushes = 0;
};

const create = (tag: string, attributes: Record<string, unknown> = {}): FakeElement => {
	log.push(`create ${tag}`);
	return { tag, id: nextId++, parent: null, children: [], attributes, events: {} };
};

function remove(parent: FakeElement, child: FakeElement): void {
	const index = parent.children.indexOf(child);
	if (index < 0) throw new Error("The engine was asked to remove an element that is not there");
	parent.children.splice(index, 1);
	child.parent = null;
}

Object.assign(globalThis, {
	__CreatePage: () => create("page"),
	__CreateView: () => create("view"),
	__CreateText: () => create("text"),
	__CreateImage: () => create("image"),
	__CreateScrollView: () => create("scroll-view"),
	__CreateElement: (tag: string) => create(tag),
	__CreateRawText: (text: string) => create("raw-text", { text }),
	__InsertElementBefore(parent: FakeElement, child: FakeElement, before?: FakeElement) {
		if (child.parent) throw new Error("The engine was given an element that has a parent");
		log.push(`insert ${child.tag}`);
		const index = before ? parent.children.indexOf(before) : parent.children.length;
		if (index < 0) throw new Error("The engine was given an anchor from another parent");
		parent.children.splice(index, 0, child);
		child.parent = parent;
	},
	__RemoveElement(parent: FakeElement, child: FakeElement) {
		log.push(`remove ${child.tag}`);
		remove(parent, child);
	},
	__SetAttribute(element: FakeElement, name: string, value: unknown) {
		log.push(`set ${name}`);
		element.attributes[name] = value;
	},
	__AddDataset(element: FakeElement, name: string, value: unknown) {
		element.attributes[`data-${name}`] = value;
	},
	__SetClasses(element: FakeElement, value: string) {
		element.attributes.class = value;
	},
	__SetInlineStyles(element: FakeElement, value: string) {
		element.attributes.style = value;
	},
	__SetID(element: FakeElement, value: string) {
		element.attributes.id = value;
	},
	__SetCSSId() {},
	__AddEvent(element: FakeElement, type: string, name: string, listener: never) {
		if (listener) element.events[`${type}:${name}`] = listener;
		else delete element.events[`${type}:${name}`];
	},
	__GetElementUniqueID: (element: FakeElement) => element.id,
	__FlushElementTree() {
		flushes++;
	},
});

/** The tree as markup, which makes a test's expectation readable. */
export function print(element: FakeElement): string {
	if (element.tag === "raw-text") return String(element.attributes.text);
	return `<${element.tag}>${element.children.map(print).join("")}</${element.tag}>`;
}

export function find(element: FakeElement, id: string): FakeElement {
	const search = (node: FakeElement): FakeElement | undefined =>
		node.attributes.id === id ? node : node.children.map(search).find(Boolean);
	const found = search(element);
	if (!found) throw new Error(`No element has the id "${id}"`);
	return found;
}
