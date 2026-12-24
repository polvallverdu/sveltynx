/**
 * What SvelteKit's remote functions take from a browser and the phone does not have. The build adds
 * these names to its files, and to no others: an app that asks whether there is a `document` or a
 * `File` still hears that there is none.
 */

import { FormData as Fields, isFile } from "sveltynx/globals/form-data";
import { fields, reset } from "sveltynx/internal/defaults";
import { setValue } from "sveltynx/renderer";

export { fetch } from "./remote-client.js";

/** A picked picture or a `File` of `@sveltynx/file-system`: an object with a `uri`. */
export class File {
	static [Symbol.hasInstance](value) {
		return isFile(value);
	}
}

/** For commands, which send a file's bytes in their JSON. */
export class ReadableFile {
	static [Symbol.hasInstance](value) {
		if (!isFile(value)) return false;
		if (typeof value.arrayBuffer === "function") return true;
		throw new Error(
			"A command sends the bytes of a file, which it cannot read from this one. Give it new File(uri) of @sveltynx/file-system, or send a form",
		);
	}
}

/** Bytes and texts, joined. Files are not among them: see remote-form-utils.ts. */
export class Blob {
	constructor(parts) {
		const all = parts.map((part) =>
			typeof part === "string" ? new TextEncoder().encode(part) : part,
		);
		const joined = new Uint8Array(all.reduce((size, { length }) => size + length, 0));
		let at = 0;
		for (const part of all) {
			joined.set(part, at);
			at += part.length;
		}
		// biome-ignore lint/correctness/noConstructorReturn: `fetch` takes bytes.
		return joined;
	}
}

/** `new FormData(form, submitter)`, for the `FormElement` of remote-form.ts. */
export class FormData extends Fields {
	constructor(form, submitter) {
		super();
		if (!form) return;
		for (const [name, value] of fields(form.node, submitter?.node ?? null))
			this.append(name, value);
	}
}

/** SvelteKit reads a copy of the form, as a field called `action` would hide the form's own. */
export class HTMLElement {
	cloneNode() {
		return this;
	}
}
export class HTMLFormElement {
	reset() {
		reset(this.node, setValue);
		this.tell("reset", {});
	}
}

/** Calls back after an object is gone. An engine without it is asked every few seconds instead. */
class Watch {
	#held = new Set();
	#timer;
	constructor(done) {
		this.done = done;
	}
	register(object, value) {
		this.#held.add({ object: new WeakRef(object), value });
		this.#timer ??= setInterval(() => this.#look(), 5000);
	}
	#look() {
		for (const item of this.#held) {
			if (item.object.deref()) continue;
			this.#held.delete(item);
			this.done(item.value);
		}
		if (this.#held.size) return;
		clearInterval(this.#timer);
		this.#timer = undefined;
	}
}
const Registry = typeof FinalizationRegistry === "function" ? FinalizationRegistry : Watch;

/**
 * Tells SvelteKit that nobody holds a query any more. A browser notices that now and then, and the
 * phone's engine at once: `{getPost(id).current}` would lose its query while it is on the screen, and
 * ask for it again for ever. So what a component makes stays as long as the component.
 */
class QueryRegistry {
	#registry;
	constructor(done) {
		this.#registry = new Registry(done);
	}
	register(object, value) {
		this.#registry.register(object, value);
		try {
			$effect.pre(() => {
				const held = new Set([object]);
				return () => held.clear();
			});
		} catch {
			// Not in a component: in a function that a tap called, for example.
		}
	}
}

export { QueryRegistry as FinalizationRegistry };

/** SvelteKit's own names for what its build knows. */
export const __SVELTEKIT_DEV__ = process.env.NODE_ENV !== "production";
