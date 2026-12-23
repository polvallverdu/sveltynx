/**
 * Each Lynx element, and the browser element that draws it on a website. The browser ones come
 * from `@lynx-js/web-elements`, so a page looks the same whether Lynx or a browser renders it.
 */
export const WEB_ELEMENTS = {
	view: "x-view",
	text: "x-text",
	image: "x-image",
	"scroll-view": "scroll-view",
	list: "x-list",
	"list-item": "list-item",
	svg: "x-svg",
	overlay: "x-overlay-ng",
	refresh: "x-refresh-view",
	viewpager: "x-viewpager-ng",
} as const;

export type LynxElementName = keyof typeof WEB_ELEMENTS;

export const isLynxElement = (name: string): name is LynxElementName =>
	Object.hasOwn(WEB_ELEMENTS, name);

/** Lynx events whose browser counterpart has another name. The rest keep theirs. */
export const WEB_EVENTS: Readonly<Record<string, string>> = {
	tap: "click",
	// Theirs have Lynx's `detail`, such as `scrollTop`. The browser's own have none.
	scroll: "lynxscroll",
	scrollend: "lynxscrollend",
};
