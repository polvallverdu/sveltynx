import { flushSync, onMount } from "svelte";
import { onNavigate } from "$app/navigation";
import { topLevel } from "./top-level.js";

/** The names of the elements around one, from the nearest on. */
function namesAround(element) {
	const names = [];
	for (let around = element.parentElement; around; around = around.parentElement) {
		const name = around.style.viewTransitionName;
		if (name && name !== "none") names.push(name);
	}
	return names;
}

/** The elements with a name in their own style, and what they look like. */
function named() {
	const found = new Map();
	for (const element of document.querySelectorAll('[style*="view-transition-name"]')) {
		const styles = getComputedStyle(element);
		const name = styles.viewTransitionName;
		const place = element.getBoundingClientRect();
		if (name === "none" || !place.height) continue;
		found.set(name, {
			element,
			inside: namesAround(element),
			place,
			corners: styles.borderTopLeftRadius,
			classes: (styles.viewTransitionClass ?? "").split(" "),
			isPicture: element.matches("img, x-image"),
			color: styles.backgroundColor,
			isOpaque: !/^rgba|\/|transparent/.test(styles.backgroundColor),
		});
	}
	return found;
}

const pseudo = (part, name) => `::view-transition-${part}(${CSS.escape(name)})`;
let lastAnimation = 0;

const slides = ({ classes }) => classes.some((one) => one.startsWith("slide-"));
const visits = ({ classes }) => classes.some((one) => one === "expand" || one.startsWith("from-"));

/** What `Visitor` does on the phones, with an element that is there only before or only after. */
function visit(name, look, enters, side) {
	const { place, classes, corners } = look;
	const target = pseudo(enters ? "new" : "old", name);
	if (side && slides(look)) {
		const way = `sveltynx-${enters ? "in" : "out"}-${enters === (side === "left") ? "right" : "left"}`;
		return `${pseudo("group", name)} { overflow: clip; } ${target} { animation-name: ${way}; }`;
	}
	const away = {
		"from-left": `translate: ${-place.right}px 0;`,
		"from-right": `translate: ${innerWidth - place.left}px 0;`,
		"from-top": `translate: 0 ${-place.bottom}px;`,
		"from-bottom": `translate: 0 ${innerHeight - place.top}px;`,
	};
	const from = classes.find((one) => one in away);
	if (!from && !classes.includes("expand")) return `${target} { animation-duration: 175ms; }`;
	// Away from the edge of the screen that it is next to.
	const isLow = (place.top + place.bottom) / 2 > innerHeight / 2;
	const hidden = from
		? away[from]
		: `opacity: 0; clip-path: inset(${isLow ? "100% 0 0 0" : "0 0 100% 0"} round ${corners});`;
	const shown = from ? "" : `clip-path: inset(0 round ${corners});`;
	const id = `sveltynx-visit-${++lastAnimation}`;
	const [start, end] = enters ? [hidden, shown] : [shown, hidden];
	return `@keyframes ${id} { from { ${start} } to { ${end} } } ${target} { animation-name: ${id}; }`;
}

/**
 * The browser took an old element with a name out of what it was in, before anyone knew that it would
 * not move on its own. So it does what the one around it does, or else the page.
 */
function follow(name, around, side) {
	const target = pseudo("old", name);
	if (!around)
		return `${target} { animation: var(--sveltynx-old); opacity: var(--sveltynx-old-opacity, 1); }`;
	if (!side || !slides(around)) return "";
	const id = `sveltynx-visit-${++lastAnimation}`;
	const way = side === "left" ? -around.place.width : around.place.width;
	return `@keyframes ${id} { to { translate: ${way}px 0; } } ${target} { animation-name: ${id}; }`;
}

/** Whether a box becomes as large as the window, or was. */
const fills = (old, now) => {
	const { width, height } = old.place.height > now.place.height ? old.place : now.place;
	return (
		!old.isPicture &&
		old.isOpaque &&
		now.isOpaque &&
		!isBar(old, now) &&
		width * height > 0.9 * innerWidth * innerHeight
	);
};
const isSame = (old, now) => ["x", "y", "width", "height"].every((key) => old[key] === now[key]);
const isBar = ({ place: old }, { place: now }) =>
	Math.abs(old.height - now.height) < 0.25 * Math.max(old.height, now.height);

/**
 * What `Traveller` does on the phones, where a browser would only scale one look by its width and
 * fade it into the other. The larger look of a picture is sharp in every size, so only that one shows.
 * The letters of a text or a bar that gets longer or shorter stay as they are. A box has its larger look all the
 * time, and the smaller one comes or goes over it.
 */
function travel(name, old, now) {
	const before = pseudo("old", name);
	const after = pseudo("new", name);
	// The browser blends the two with an animation, which only `!important` is stronger than.
	const both = (styles) =>
		`${pseudo("group", name)} { overflow: clip; } ${before}, ${after} { ${styles} mix-blend-mode: normal !important; }`;
	const isShorter = old.place.width > now.place.width;
	if (old.isPicture && now.isPicture) {
		return `${both("width: 100%; height: 100%; object-fit: cover; animation: none;")}
			${isShorter ? `${after} { opacity: 0; }` : ""}`;
	}
	if (!old.isOpaque || !now.isOpaque)
		return isBar(old, now) ? `${before}, ${after} { width: auto; height: 100%; }` : "";
	if (isBar(old, now)) {
		if (Math.abs(old.place.width - now.place.width) < 1) return "";
		return `${both("width: auto; height: 100%;")} ${isShorter ? before : after} { animation: none; }`;
	}
	const isGrowing = old.place.width * old.place.height < now.place.width * now.place.height;
	const [large, small, { color }] = isGrowing ? [after, before, old] : [before, after, now];
	return `${both("width: 100%; height: auto;")}
		${large} { animation: none; }
		${small} { z-index: 1; height: 100%; object-fit: contain; object-position: top; background-color: ${color};
			animation-duration: 125ms; animation-timing-function: linear; ${isGrowing ? "" : "animation-delay: 25ms;"} }`;
}

/**
 * The corners on the way. While the smaller look of a box shows, they are the ones of that, or its color
 * would show around them.
 */
function cornersOf(old, now, easing) {
	const [from, to] = [{ borderRadius: old.corners }, { borderRadius: now.corners }];
	if (old.isPicture || !old.isOpaque || !now.isOpaque || isBar(old, now))
		return [{ ...from, easing }, to];
	const isGrowing = old.place.width * old.place.height < now.place.width * now.place.height;
	return isGrowing
		? [from, { ...from, offset: 0.25, easing }, to]
		: [from, { ...to, offset: 0.05 }, to];
}

/** Which way things slide, if one takes another's place. What comes says it, as what goes is from before. */
function slideOf(coming, going) {
	const only = (found, others) =>
		[...found].flatMap(([name, { classes }]) => (others.has(name) ? [] : classes));
	if (!slides({ classes: only(going, coming) })) return "";
	const classes = only(coming, going);
	return classes.includes("slide-left") ? "left" : classes.includes("slide-right") ? "right" : "";
}

/**
 * The names from back to front. That is how the new ones are, and one that goes stays behind what it
 * was behind.
 */
function order(before, after) {
	const names = [...after.keys()];
	const old = [...before.keys()];
	for (const [index, name] of [...old.entries()].reverse()) {
		if (after.has(name)) continue;
		const next = old.slice(index + 1).find((one) => names.includes(one));
		names.splice(next === undefined ? names.length : names.indexOf(next), 0, name);
	}
	return names;
}

/**
 * The rows of a `List` are not drawn until the browser knows that they are on the screen, and then it has
 * no look of what is in them either. Returns what undoes it.
 */
function draw(element) {
	const row = element.closest(".sveltynx-row");
	if (!row) return () => {};
	row.style.contentVisibility = "visible";
	return () => {
		row.style.contentVisibility = "";
	};
}

const root = () => document.documentElement;
/** `web.css` takes the names away then. */
const rest = () => {
	root().dataset.sveltynxMotion = "none";
};

/** Lets the browser change the page with [change], and makes everything move as on the phones. */
function start(change, motion = "", isBack = false) {
	const isWithin = !motion;
	const isReduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
	// Then nothing moves, and the page only fades.
	root().dataset.sveltynxMotion = isReduced ? "reduced" : "";
	const before = named();
	const styles = document.createElement("style");
	const pairs = [];
	const unnamed = [];
	const undo = [];
	const transition = document.startViewTransition(async () => {
		await change();
		if (isReduced) return;
		const after = named();
		let container = false;
		const opposite = { left: "right", right: "left", "": "" };
		const side = isBack ? opposite[slideOf(before, after)] : slideOf(after, before);
		const moving = new Set();
		for (const name of order(before, after)) {
			const [old, now] = [before.get(name), after.get(name)];
			// What stays where it is only has to be over what moves behind it.
			const stays =
				old && now && !moving.size && old.element === now.element && isSame(old.place, now.place);
			// Within a page, one that is in no other fades in its place, as what is not on the page does.
			const travels = (look) =>
				visits(look) || (side && slides(look)) || (isWithin && !look.inside.length);
			if (stays || !((old && now) || travels(old ?? now))) continue;
			moving.add(name);
			if (now) undo.push(draw(now.element));
			styles.textContent += `${pseudo("group", name)} { z-index: ${moving.size}; }`;
			if (old && now) {
				container ||= fills(old, now);
				styles.textContent += travel(name, old, now);
				pairs.push([name, old, now]);
			} else styles.textContent += visit(name, now ?? old, Boolean(now), side);
		}
		for (const [name, old] of before) {
			if (moving.has(name)) continue;
			const now = after.get(name);
			if (now && isSame(old.place, now.place)) {
				// Until the old page is gone, which has a hole there.
				styles.textContent += `${pseudo("old", name)} { animation: 175ms step-end both sveltynx-gone; }`;
				continue;
			}
			const around = old.inside.find((name) => moving.has(name));
			styles.textContent += follow(name, before.get(around), side);
		}
		for (const [name, { element }] of after) {
			if (moving.has(name)) continue;
			unnamed.push([element, element.style.viewTransitionName]);
			element.style.viewTransitionName = "none";
		}
		document.head.append(styles);
		if (container) root().dataset.sveltynxMotion = isBack ? "container-back" : "container";
		else if (!moving.size) root().dataset.sveltynxMotion = motion;
	});
	const roundCorners = () => {
		for (const [name, old, now] of pairs) {
			const pseudoElement = pseudo("group", name);
			const styles = getComputedStyle(root(), pseudoElement);
			const corners = root().animate(cornersOf(old, now, styles.animationTimingFunction), {
				pseudoElement,
				duration: Number.parseFloat(styles.animationDuration) * 1000,
				fill: "both",
			});
			// Else it would be there for the next one with the name.
			undo.push(() => corners.cancel());
		}
	};
	// The browser skips it when another one starts, or the window is hidden.
	transition.ready.then(roundCorners, () => {});
	running = transition;
	transition.finished.finally(() => {
		styles.remove();
		for (const one of undo) one();
		for (const [element, name] of unnamed)
			if (element.style.viewTransitionName === "none") element.style.viewTransitionName = name;
		if (running === transition) rest();
	});
}
let running;

export function pageTransitions() {
	/** The pages under this one, as the phone's stack of screens has them. */
	let open = [];
	onMount(rest);
	onNavigate(({ from, to, type, delta, complete }) => {
		const [old, now] = [from, to].map((page) => page && page.url.pathname + page.url.search);
		const isTab = topLevel.has(now) && !(type === "popstate" && delta < 0 && open.includes(now));
		if (open.at(-1) !== old) open = [old];
		// As on the phone, going to a page that is open goes back to it.
		const index = open.indexOf(now);
		const isBack = type === "popstate" ? delta < 0 : index >= 0;
		open = isTab ? [now] : index >= 0 ? open.slice(0, index + 1) : [...open, now];
		if (!document.startViewTransition || old === now) return;
		return new Promise((resolve) => {
			start(
				() => {
					resolve();
					return complete;
				},
				isTab ? "fade" : isBack ? "back" : "forward",
				isBack && !isTab,
			);
		});
	});
}

export function startViewTransition(update) {
	if (!document.startViewTransition) return void update();
	start(() => flushSync(() => void update()));
}
