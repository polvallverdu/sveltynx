import type { LynxNode } from "./node.js";

type Rect = { left: number; top: number; width: number; height: number };

type Viewport = {
	x: number;
	y: number;
	bounds?: Rect;
	listening: boolean;
};

function intersect(a: Rect, b: Rect): Rect {
	const left = Math.max(a.left, b.left);
	const top = Math.max(a.top, b.top);
	return {
		left,
		top,
		width: Math.max(0, Math.min(a.left + a.width, b.left + b.width) - left),
		height: Math.max(0, Math.min(a.top + a.height, b.top + b.height) - top),
	};
}

/** AppKit controls are siblings of the Clay surface in the window. Clay supplies their layout
 * frames in document coordinates and does not move them when a scroll view's content moves. */
export class DesktopOverlays {
	private readonly viewports = new Map<LynxNode, Viewport>();
	private readonly controls = new Map<LynxNode, Viewport[]>();
	private readonly previous = new WeakMap<LynxNode, string>();
	private structureChanged = true;
	private queued = false;

	constructor(
		private readonly tags: Set<string>,
		private readonly root: LynxNode,
		private readonly listen: (node: LynxNode) => void,
	) {}

	invalidateTree(): void {
		this.structureChanged = true;
	}

	tracks(node: LynxNode): boolean {
		return this.viewports.has(node);
	}

	scroll(node: LynxNode, detail: Record<string, unknown> | undefined): void {
		const viewport = this.viewports.get(node);
		const x = detail?.scrollLeft;
		const y = detail?.scrollTop;
		if (!viewport || typeof x !== "number" || typeof y !== "number") return;
		viewport.listening = true;
		viewport.x = x;
		viewport.y = y;
		this.schedule();
	}

	afterLayout(): void {
		if (this.structureChanged) {
			this.structureChanged = false;
			this.scan();
		}
		for (const [node, viewport] of this.viewports) {
			void node.invoke("boundingClientRect").then(
				(value) => {
					viewport.bounds = value as Rect;
					this.schedule();
				},
				() => {},
			);
		}
		this.schedule();
	}

	private scan(): void {
		const seen = new Set<LynxNode>();
		this.controls.clear();
		const visit = (node: LynxNode, parents: LynxNode[]) => {
			if (this.tags.has(node.data)) {
				this.controls.set(
					node,
					parents.map((parent) => {
						seen.add(parent);
						return this.viewport(parent);
					}),
				);
			}
			const next = node.data === "scroll-view" ? [...parents, node] : parents;
			for (let child = node.first; child; child = child.next) visit(child, next);
		};
		visit(this.root, []);
		for (const node of this.viewports.keys()) {
			if (seen.has(node)) continue;
			this.viewports.delete(node);
			this.listen(node);
		}
	}

	private viewport(node: LynxNode): Viewport {
		const current = this.viewports.get(node);
		if (current) return current;
		const viewport: Viewport = { x: 0, y: 0, listening: false };
		this.viewports.set(node, viewport);
		this.listen(node);
		void node.invoke("getScrollInfo").then(
			(value) => {
				if (viewport.listening) return;
				const info = value as { scrollX?: number; scrollY?: number };
				viewport.x = info.scrollX ?? 0;
				viewport.y = info.scrollY ?? 0;
				this.schedule();
			},
			() => {},
		);
		return viewport;
	}

	private schedule(): void {
		if (this.queued || !this.controls.size) return;
		this.queued = true;
		queueMicrotask(() => {
			this.queued = false;
			this.apply();
		});
	}

	private apply(): void {
		// One traversal from the outside in makes the inner viewport move with its outer scroll view.
		let sent = false;
		for (const [node, viewports] of this.controls) {
			if (viewports.some(({ bounds }) => !bounds)) continue;
			let x = 0;
			let y = 0;
			let clip: Rect | undefined;
			for (const viewport of viewports) {
				if (!viewport.bounds) break;
				const bounds = {
					...viewport.bounds,
					left: viewport.bounds.left - x,
					top: viewport.bounds.top - y,
				};
				clip = clip ? intersect(clip, bounds) : bounds;
				x += viewport.x;
				y += viewport.y;
			}
			const geometry = { x, y, ...clip };
			const key = JSON.stringify(geometry);
			if (this.previous.get(node) === key || !node.native) continue;
			this.previous.set(node, key);
			__InvokeUIMethod(node.native, "setScrollGeometry", geometry, ({ code }) => {
				if (code !== 0 && this.previous.get(node) === key) this.previous.delete(node);
			});
			sent = true;
		}
		if (sent) __FlushElementTree();
	}
}
