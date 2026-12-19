import type { LynxNode } from "./node.js";

export type Rect = { left: number; top: number; width: number; height: number };

type Viewport = {
	list: boolean;
	x: number;
	y: number;
	bounds?: Rect;
	listening: boolean;
};

type Control = { viewports: Viewport[]; hidden: boolean; frame?: Rect };

export function intersect(a: Rect, b: Rect): Rect {
	const left = Math.max(a.left, b.left);
	const top = Math.max(a.top, b.top);
	return {
		left,
		top,
		width: Math.max(0, Math.min(a.left + a.width, b.left + b.width) - left),
		height: Math.max(0, Math.min(a.top + a.height, b.top + b.height) - top),
	};
}

/** AppKit controls are siblings of the Clay surface in the window. Scroll views supply
 * document coordinates. Virtual lists report current window coordinates for their rows. */
export class DesktopOverlays {
	private readonly viewports = new Map<LynxNode, Viewport>();
	private controls = new Map<LynxNode, Control>();
	private readonly activeRows = new WeakSet<LynxNode>();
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

	/** Looks again soon, for a change that may lay nothing out again, such as switching tabs. */
	private rescanQueued = false;
	rescan(): void {
		this.invalidateTree();
		if (this.rescanQueued) return;
		this.rescanQueued = true;
		queueMicrotask(() => {
			this.rescanQueued = false;
			this.afterLayout();
		});
	}

	listRow(node: LynxNode, active: boolean): void {
		if (active) this.activeRows.add(node);
		else this.activeRows.delete(node);
		this.invalidateTree();
	}

	tracks(node: LynxNode): boolean {
		return this.viewports.has(node);
	}

	scroll(node: LynxNode, detail: Record<string, unknown> | undefined): void {
		const viewport = this.viewports.get(node);
		const x = detail?.scrollLeft;
		const y = detail?.scrollTop;
		if (!viewport) return;
		if (viewport.list) {
			this.measure(viewport);
			return;
		}
		if (typeof x !== "number" || typeof y !== "number") return;
		viewport.listening = true;
		viewport.x = x;
		viewport.y = y;
		this.schedule();
	}

	listSettled(node: LynxNode): void {
		const viewport = this.viewports.get(node);
		if (viewport?.list) this.measure(viewport);
	}

	afterLayout(): void {
		if (this.structureChanged) {
			this.structureChanged = false;
			this.scan();
		}
		this.measure();
		this.schedule();
	}

	private measure(scrolledList?: Viewport): void {
		let requested = false;
		const read = (node: LynxNode, update: (bounds: Rect) => void) => {
			if (!node.native) return;
			__InvokeUIMethod(node.native, "boundingClientRect", {}, ({ code, data }) => {
				if (code === 0 && data) {
					update(data as Rect);
					this.schedule();
				}
			});
			requested = true;
		};
		const nested = new Set<Viewport>();
		for (const [node, control] of this.controls) {
			if (control.hidden) continue;
			const index = scrolledList ? control.viewports.indexOf(scrolledList) : -1;
			if (index !== -1) {
				for (const viewport of control.viewports.slice(index + 1)) nested.add(viewport);
			}
			if (scrolledList ? index !== -1 : control.viewports.some(({ list }) => list))
				read(node, (frame) => {
					control.frame = frame;
				});
		}
		for (const [node, viewport] of this.viewports) {
			if (!scrolledList || nested.has(viewport))
				read(node, (bounds) => {
					viewport.bounds = bounds;
				});
		}
		if (requested) __FlushElementTree();
	}

	private scan(): void {
		const seen = new Set<LynxNode>();
		const previous = this.controls;
		this.controls = new Map();
		// A page-drawn sheet or popover marks itself `desktop-modal`. AppKit views sit above the whole
		// page, so the controls outside the topmost one are hidden while it is shown. A popover marks what
		// it points at `desktop-modal-keep`, so its own button stays.
		let modal: LynxNode | undefined;
		const find = (node: LynxNode) => {
			if (node.attributes?.has("desktop-modal")) modal = node;
			for (let child = node.first; child; child = child.next) find(child);
		};
		find(this.root);
		// What is on a screen the app has left, such as another tab or a screen under the top one, is
		// hidden in the page but still laid out, so its AppKit views are hidden too.
		const covered = (node: LynxNode) => {
			for (let at: LynxNode | null = node; at; at = at.parent)
				if (at.attributes?.has("desktop-inactive")) return true;
			if (!modal) return false;
			for (let at: LynxNode | null = node; at; at = at.parent)
				if (at === modal || at.attributes?.has("desktop-modal-keep")) return false;
			return true;
		};
		const visit = (node: LynxNode, parents: LynxNode[], hidden: boolean) => {
			const recycled =
				hidden ||
				(node.data === "list-item" &&
					parents.some((parent) => parent.data === "list") &&
					!this.activeRows.has(node));
			if (this.tags.has(node.data)) {
				this.controls.set(node, {
					hidden: recycled || covered(node),
					frame: recycled ? undefined : previous.get(node)?.frame,
					viewports: parents.map((parent) => {
						seen.add(parent);
						return this.viewport(parent);
					}),
				});
			}
			const scrolls = node.data === "scroll-view" || node.data === "list";
			const next = scrolls ? [...parents, node] : parents;
			for (let child = node.first; child; child = child.next) visit(child, next, recycled);
		};
		visit(this.root, [], false);
		for (const node of this.viewports.keys()) {
			if (seen.has(node)) continue;
			this.viewports.delete(node);
			this.listen(node);
		}
	}

	private viewport(node: LynxNode): Viewport {
		const current = this.viewports.get(node);
		if (current) return current;
		const viewport: Viewport = { list: node.data === "list", x: 0, y: 0, listening: false };
		this.viewports.set(node, viewport);
		this.listen(node);
		if (viewport.list) return viewport;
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
		for (const [node, { viewports, frame, hidden }] of this.controls) {
			if (
				!hidden &&
				(viewports.some(({ bounds }) => !bounds) || (viewports.some(({ list }) => list) && !frame))
			)
				continue;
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
			const geometry = { x, y, ...clip, ...(frame && { frame }), ...(hidden && { hidden }) };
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
