import { draw } from "./draw.js";
import type { NativeElement } from "./papi.js";

/** Lynx's own event, with what the DOM has on it and handlers for both platforms use. */
export interface LynxEventObject {
	type: string;
	detail?: Record<string, unknown>;
	currentTarget?: unknown;
	defaultPrevented?: boolean;
	preventDefault?(): void;
	[key: string]: unknown;
}

/** What a `<list>` asks for while the user scrolls. `List.svelte` in `@sveltynx/kit` answers. */
export interface ListRows {
	/** Draws a row, and gives its `<list-item>`. */
	draw(index: number): LynxNode;
	/** The row went out of sight, so its elements can show another one. */
	release(item: LynxNode): void;
}

export type NodeType = "fragment" | "element" | "text" | "comment";

/**
 * A node as Svelte sees it. Svelte walks the tree to find the nodes it updates, and marks its
 * blocks with comments. Keeping the links here answers both without asking the engine, which never
 * learns about fragments and comments: their `native` is null.
 */
export class LynxNode {
	parent: LynxNode | null = null;
	previous: LynxNode | null = null;
	next: LynxNode | null = null;
	first: LynxNode | null = null;
	last: LynxNode | null = null;
	attributes: Map<string, unknown> | null = null;
	listeners: Map<string, Set<(event: LynxEventObject) => void>> | null = null;
	/** What an `<input>` or `<textarea>` holds, which the user changes too. */
	value = "";
	/** What a form's reset brings back. */
	initial: string | null = null;

	/** The `view-transition-name` and `view-transition-class` of its own style. */
	transitionName: string | null = null;
	transitionClass: string | null = null;

	/** Set on a `<list>` by the component that draws its rows. */
	rows: ListRows | null = null;

	constructor(
		readonly type: NodeType,
		/** An element's tag, or the data of a text or a comment. */
		public data: string,
		readonly native: NativeElement | null = null,
	) {}

	/** Calls one of Lynx's methods for this element, such as `scrollTo` on a `<scroll-view>`. */
	invoke(method: string, params: Record<string, unknown> = {}): Promise<unknown> {
		return new Promise((resolve, reject) => {
			if (!this.native) return reject(new Error(`A ${this.type} has no methods`));
			let hasReturned = false;
			let error: Error | undefined;
			__InvokeUIMethod(this.native, method, params, ({ code, data }) => {
				if (code === 0) return resolve(data);
				error = new Error(`${method} failed on <${this.data}>: ${JSON.stringify(data)}`);
				if (hasReturned) reject(error);
			});
			draw();
			// iOS can answer during the call. Lynx looks for promises that failed without a `catch` right
			// after the answer, and nobody could add one yet.
			hasReturned = true;
			if (error) reject(error);
		});
	}

	focus(): void {
		void this.invoke("focus").catch(() => {});
	}

	blur(): void {
		void this.invoke("blur").catch(() => {});
	}

	/** The nearest element with this tag that this node is in. */
	closest(tag: string): LynxNode | null {
		let node: LynxNode | null = this;
		while (node && node.data !== tag) node = node.parent;
		return node;
	}

	unlink(): void {
		const { parent, previous, next } = this;
		if (!parent) return;
		if (previous) previous.next = next;
		else parent.first = next;
		if (next) next.previous = previous;
		else parent.last = previous;
		this.parent = this.previous = this.next = null;
	}

	linkBefore(parent: LynxNode, anchor: LynxNode | null): void {
		this.parent = parent;
		this.next = anchor;
		this.previous = anchor ? anchor.previous : parent.last;
		if (this.previous) this.previous.next = this;
		else parent.first = this;
		if (anchor) anchor.previous = this;
		else parent.last = this;
	}

	/** The element to insert before: the first sibling after this one the engine knows. */
	nextNative(): NativeElement | undefined {
		let node = this.next;
		while (node && !node.native) node = node.next;
		return node?.native ?? undefined;
	}
}
