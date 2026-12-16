import type { NativeElement } from "./papi.js";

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
	listeners: Map<string, Set<(event: unknown) => void>> | null = null;

	constructor(
		readonly type: NodeType,
		/** An element's tag, or the data of a text or a comment. */
		public value: string,
		readonly native: NativeElement | null = null,
	) {}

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
