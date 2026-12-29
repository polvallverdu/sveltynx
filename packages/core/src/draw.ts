let isDrawing = false;
const waiting = new Set<() => void>();

/**
 * Has the phone draw every change so far. A view can say that it has a new place while the ones after
 * it still get theirs, as `onlayoutchange` does, and the engine finishes what Svelte had to do before
 * it goes on. Drawn right then, the views that are left would get their newer place first and the
 * older one last, and keep that. So a call from in there waits, and `again` runs after this one.
 * False if it has to wait.
 */
export function draw(again: () => void = draw): boolean {
	if (isDrawing) {
		waiting.add(again);
		return false;
	}
	isDrawing = true;
	try {
		__FlushElementTree();
	} finally {
		isDrawing = false;
		if (waiting.size) {
			const calls = [...waiting];
			waiting.clear();
			queueMicrotask(() => {
				for (const call of calls) call();
			});
		}
	}
	return true;
}
