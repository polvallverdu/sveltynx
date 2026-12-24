/**
 * SvelteKit's remote forms on the phone's elements. SvelteKit's own code runs, and gets a form that
 * answers what it asks of a browser's.
 */
import { watchFields, watchForm } from "sveltynx/internal/defaults";
import type { LynxEventObject, LynxNode } from "sveltynx/internal/node";
import { HTMLFormElement } from "./remote-globals.svelte.js";
import { getRouter } from "./router.js";

watchFields();

const attribute = (node: LynxNode, name: string) => node.attributes?.get(name);
const text = (node: LynxNode, name: string) => String(attribute(node, name) ?? "");
const address = (node: LynxNode, name: string) => getRouter().resolve(text(node, name)).href;

function* below(node: LynxNode): Generator<LynxNode> {
	for (let child = node.first; child; child = child.next) {
		yield child;
		yield* below(child);
	}
}

/** A field, or the button that sent the form. */
class FieldElement {
	readonly #node: LynxNode;
	constructor(node: LynxNode) {
		this.#node = node;
	}
	/** Not a field of its own, see `FormElement`. */
	get node() {
		return this.#node;
	}
	get name() {
		return text(this.node, "name");
	}
	get type() {
		return text(this.node, "type") || (this.node.data === "button" ? "submit" : "text");
	}
	get tagName() {
		return this.node.data.toUpperCase();
	}
	get value() {
		return this.node.data === "button" ? text(this.node, "value") : this.node.value;
	}
	get files() {
		return attribute(this.node, "files") ?? [];
	}
	get formMethod() {
		return text(this.node, "formmethod").toLowerCase();
	}
	get formAction() {
		return address(this.node, "formaction");
	}
	hasAttribute(name: string) {
		return attribute(this.node, name) !== undefined;
	}
	getAttribute(name: string) {
		const value = attribute(this.node, name);
		return value === undefined ? null : String(value);
	}
}

type Listener = (event: object) => unknown;

/** What a page gets as `form.element`, too. */
export class FormElement extends HTMLFormElement {
	readonly #listeners = new Map<string, Set<Listener>>();
	readonly #node: LynxNode;

	constructor(node: LynxNode) {
		super();
		this.#node = node;
	}
	/**
	 * Not a field of its own. SvelteKit prints the form with a warning, and Lynx's `console` ends the
	 * app when it prints something that leads back to itself, as nodes do.
	 */
	get node() {
		return this.#node;
	}
	get method() {
		return (text(this.node, "method") || "get").toLowerCase();
	}
	get action() {
		return address(this.node, "action");
	}
	get enctype() {
		return text(this.node, "enctype");
	}
	/** A phone opens no second window. */
	get target() {
		return "";
	}
	get isConnected() {
		let node: LynxNode | null = this.node;
		while (node?.parent) node = node.parent;
		return node?.data === "page";
	}
	/** Knows the two things that SvelteKit looks for: the button that sends the form, and a name. */
	querySelectorAll(selector: string): FieldElement[] {
		const name = /^\[name="(.*)"\]$/.exec(selector)?.[1];
		const isWanted = (node: LynxNode) =>
			name === undefined
				? text(node, "type") === "submit" || (node.data === "button" && !text(node, "type"))
				: attribute(node, "name") === name;
		return [...below(this.node)].filter(isWanted).map((node) => new FieldElement(node));
	}
	querySelector(selector: string): FieldElement | null {
		return this.querySelectorAll(selector)[0] ?? null;
	}
	addEventListener(type: string, listener: Listener): void {
		const listeners = this.#listeners.get(type) ?? new Set();
		this.#listeners.set(type, listeners.add(listener));
		if (type !== "submit") return;
		this.node.listeners ??= new Map();
		const own = this.node.listeners.get("submit") ?? new Set();
		this.node.listeners.set("submit", own.add(this.#submit));
		watchForm(this.node, (type, field) => this.tell(type, { target: new FieldElement(field) }));
	}
	/** SvelteKit takes its listeners off when the form goes. */
	removeEventListener(type: string, listener: Listener): void {
		this.#listeners.get(type)?.delete(listener);
		if (type !== "submit") return;
		this.node.listeners?.get("submit")?.delete(this.#submit);
		watchForm(this.node, undefined);
	}
	readonly #submit = (event: LynxEventObject) => {
		const submitter = event.submitter as LynxNode | null;
		this.tell("submit", {
			target: this,
			submitter: submitter && new FieldElement(submitter),
			preventDefault: () => event.preventDefault?.(),
		});
	};
	tell(type: string, event: object): void {
		for (const listener of [...(this.#listeners.get(type) ?? [])]) listener(event);
	}
}

/** The build puts this around the form that SvelteKit's attachment gets. */
export const phoneForm = (node: LynxNode): FormElement => new FormElement(node);

/** `on` of `svelte/events`, whose own one listens to an element of the renderer. */
export function on(form: FormElement, type: string, listener: Listener): () => void {
	form.addEventListener(type, listener);
	return () => form.removeEventListener(type, listener);
}
