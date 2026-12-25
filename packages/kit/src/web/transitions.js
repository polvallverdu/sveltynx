import { onNavigate } from "$app/navigation";

/** The elements with a name in their own style, and what they look like. */
function named() {
	const found = new Map();
	for (const element of document.querySelectorAll('[style*="view-transition-name"]')) {
		const { viewTransitionName: name, borderTopLeftRadius: corners } = getComputedStyle(element);
		const { width, height } = element.getBoundingClientRect();
		const isPicture = element.matches("img, x-image");
		if (name !== "none" && height) found.set(name, { width, height, corners, isPicture });
	}
	return found;
}

/**
 * What `SharedMotion` does on the phones, where a browser would only scale one look by its width and
 * fade it into the other. The larger look of a picture is sharp in every size, so only that one shows.
 * The letters of a bar that gets longer or shorter stay as they are.
 */
function stylesOf(name, old, now) {
	const id = CSS.escape(name);
	const group = `::view-transition-group(${id})`;
	const before = `::view-transition-old(${id})`;
	const after = `::view-transition-new(${id})`;
	// The browser blends the two with an animation, which only `!important` is stronger than.
	const both = (styles) =>
		`${group} { overflow: clip; } ${before}, ${after} { ${styles} mix-blend-mode: normal !important; }`;
	const isShorter = old.width > now.width;
	if (old.isPicture && now.isPicture) {
		return `${both("width: 100%; height: 100%; object-fit: cover; animation: none;")}
			${isShorter ? `${after} { opacity: 0; }` : ""}`;
	}
	const isBar = Math.abs(old.height - now.height) < 0.25 * Math.max(old.height, now.height);
	if (!isBar || Math.abs(old.width - now.width) < 1) return "";
	return `${both("width: auto; height: 100%;")} ${isShorter ? before : after} { animation: none; }`;
}

export function pageTransitions() {
	onNavigate(({ complete }) => {
		if (!document.startViewTransition) return;
		if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
		return new Promise((resolve) => {
			const before = named();
			const styles = document.createElement("style");
			const pairs = [];
			const transition = document.startViewTransition(async () => {
				resolve();
				await complete;
				for (const [name, now] of named()) {
					const old = before.get(name);
					const css = old && stylesOf(name, old, now);
					if (!css) continue;
					styles.textContent += css;
					pairs.push({ name, corners: [old.corners, now.corners] });
				}
				document.head.append(styles);
			});
			const roundCorners = () => {
				for (const { name, corners } of pairs) {
					const pseudoElement = `::view-transition-group(${CSS.escape(name)})`;
					const { animationDuration, animationTimingFunction } = getComputedStyle(
						document.documentElement,
						pseudoElement,
					);
					document.documentElement.animate(
						{ borderRadius: corners },
						{
							pseudoElement,
							duration: Number.parseFloat(animationDuration) * 1000,
							easing: animationTimingFunction,
							fill: "both",
						},
					);
				}
			};
			// The browser skips it when another one starts, or the window is hidden.
			transition.ready.then(roundCorners, () => {});
			transition.finished.finally(() => styles.remove());
		});
	});
}
