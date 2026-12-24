/**
 * How wide the playground's preview is. The frame has that width in CSS pixels, so `@media` in it
 * answers as in a window of that width, and it is drawn smaller where there is less space. The width
 * is all there is to know: the views are names for some widths.
 */

/** The views, by the name they have in a link. */
export const VIEWS = {
	phone: 390,
	tablet: 820,
	"tablet-landscape": 1180,
	desktop: 1280,
} as const;
export type View = keyof typeof VIEWS;

export const LEAST = 320;
export const MOST = 1920;

/** The view that is this wide, if one is. */
export const viewOf = (width: number) =>
	(Object.keys(VIEWS) as View[]).find((view) => VIEWS[view] === width);

/** A width the preview can have. */
export const allowed = (width: number) => Math.round(Math.min(Math.max(width, LEAST), MOST));

/** The width a link asks for with `view=tablet` or `view=700`. A phone's without it. */
export function widthIn(hash: string): number {
	const asked = new URLSearchParams(hash.slice(1)).get("view") ?? "";
	if (Object.hasOwn(VIEWS, asked)) return VIEWS[asked as View];
	return /^\d{1,5}$/.test(asked) ? allowed(Number(asked)) : VIEWS.phone;
}

/** `hash` with the width in it. A phone's is left out, so such a link is as it always was. */
export function withWidth(hash: string, width: number): string {
	// Only what the playground reads: the address may also name a heading of the page.
	const code = /^#(?:code|demo)=[^&]*/.exec(hash)?.[0];
	if (width === VIEWS.phone) return code ?? "";
	return `${code ? `${code}&` : "#"}view=${viewOf(width) ?? width}`;
}

/** The space it needs beside the code. */
export const roomFor = (width: number) =>
	width < 600 ? "small" : width < 1000 ? "medium" : "large";

/**
 * The height of such a screen, and the least of it that is shown. With less space than that the
 * preview gets smaller, so a tablet that stands is always taller than it is wide.
 */
const heights = {
	small: { full: 844, least: 380 },
	medium: { full: 1180, least: 900 },
	large: { full: 800, least: 640 },
};

export interface Fit {
	/** The frame's height, in its own pixels. */
	height: number;
	/** What the frame is drawn at. Never more than 1. */
	scale: number;
}

/** Fits a frame of `width` into the space there is. `edge` is the border around it, on each side. */
export function fit(width: number, space: { width: number; height: number }, edge = 0): Fit {
	const { full, least } = heights[roomFor(width)];
	const scale = Math.min(1, space.width / (width + 2 * edge), space.height / (least + 2 * edge));
	// Before the page has a layout there is no space at all.
	if (!(scale > 0)) return { height: full, scale: 1 };
	return { height: Math.min(full, Math.floor(space.height / scale) - 2 * edge), scale };
}
