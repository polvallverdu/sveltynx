/**
 * What `<a>`, `<button>` and `<form>` do by themselves. SvelteKit's links and form actions are made
 * of them, so pages use them on the phone too. They look like a `<view>`.
 */
import type { LynxEventObject, LynxNode } from "./node.js";

export interface Submit extends LynxEventObject {
	type: "submit";
	currentTarget: LynxNode;
	submitter: LynxNode | null;
}

interface Router {
	follow(link: LynxNode): void;
	submit(form: LynxNode, submitter: LynxNode | null): void;
}
let router: Router | undefined;

/** The router takes these over. Without one a link and a form do nothing. */
export function setRouter(next: Router): void {
	router = next;
}

/** What happens in the fields of a form, for SvelteKit's remote forms, which show it. */
type Watcher = (type: "input" | "focusout", field: LynxNode) => void;
const watchers = new WeakMap<LynxNode, Watcher>();
let isWatching = false;

/** Makes fields tell when they lose the focus. An app without remote forms does not need to know. */
export function watchFields(): void {
	isWatching = true;
}
export function watchForm(form: LynxNode, watcher: Watcher | undefined): void {
	if (watcher) watchers.set(form, watcher);
	else watchers.delete(form);
}

const attribute = (node: LynxNode, name: string) => node.attributes?.get(name);

/** As on the web, a disabled button hears no taps. */
export function isDisabled(node: LynxNode): boolean {
	if (node.data !== "button" && node.data !== "input" && node.data !== "textarea") return false;
	const disabled = attribute(node, "disabled");
	return disabled !== undefined && disabled !== false;
}

export function hasDefault(node: LynxNode, source: string): boolean {
	if (source === "tap") return node.data === "a" || node.data === "button";
	if (source === "confirm") return node.data === "input";
	if (source !== "input" && !(source === "blur" && isWatching)) return false;
	return node.data === "input" || node.data === "textarea";
}

export function runDefault(node: LynxNode, source: string): void {
	if (source === "tap" && node.data === "a") {
		if (attribute(node, "href") != null) router?.follow(node);
		return;
	}
	const form = node.closest("form");
	if (source === "input" || source === "blur") {
		if (form) watchers.get(form)?.(source === "input" ? source : "focusout", node);
		return;
	}
	if (form && (source === "confirm" || (attribute(node, "type") ?? "submit") === "submit")) {
		submit(form, source === "tap" ? node : null);
	}
}

export function submit(form: LynxNode, submitter: LynxNode | null = null): void {
	const event: Submit = {
		type: "submit",
		currentTarget: form,
		target: form,
		submitter,
		defaultPrevented: false,
		preventDefault() {
			event.defaultPrevented = true;
		},
	};
	for (const handler of [...(form.listeners?.get("submit") ?? [])]) handler(event);
	if (!event.defaultPrevented) router?.submit(form, submitter);
}

/**
 * A form's fields as a browser would send them. An `<input type="file">` has the files that the app
 * gave its `files`, as the phone has no such field of its own.
 */
export function* fields(
	form: LynxNode,
	submitter: LynxNode | null = null,
): Generator<[string, unknown]> {
	for (let node = form.first; node; node = node.next) {
		const name = attribute(node, "name");
		if (typeof name === "string" && !isDisabled(node)) {
			if (attribute(node, "type") === "file") {
				const files = attribute(node, "files") as ArrayLike<unknown> | null | undefined;
				for (const file of Array.from(files ?? [])) yield [name, file];
			} else if (node.data === "input" || node.data === "textarea") yield [name, node.value];
			else if (node === submitter) yield [name, String(attribute(node, "value") ?? "")];
		}
		yield* fields(node, submitter);
	}
}

/** Empties a form's fields, or brings back the values they started with. */
export function reset(form: LynxNode, setValue: (node: LynxNode, value: string) => void): void {
	for (let node = form.first; node; node = node.next) {
		if (
			(node.data === "input" || node.data === "textarea") &&
			attribute(node, "type") !== "hidden" &&
			attribute(node, "type") !== "file"
		) {
			const value = node.initial ?? "";
			setValue(node, value);
			// `bind:value` hears about it this way.
			const event = { type: "input", detail: { value }, currentTarget: node, target: node };
			for (const handler of [...(node.listeners?.get("input") ?? [])]) handler(event);
		}
		reset(node, setValue);
	}
}
