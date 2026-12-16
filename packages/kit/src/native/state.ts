import { getContext, setContext } from "svelte";
import { getRouter, type Navigation, type Page } from "./router.js";

const PAGE = Symbol("page");

export const setPage = (page: Page): void => void setContext(PAGE, page);

/** The screen the component is on. The build puts this in place of `page` in components. */
export const screenPage = (): Page => getContext<Page | undefined>(PAGE) ?? page;

const read = <Key extends keyof Page>(key: Key): Page[Key] => {
	const top = getRouter().top;
	if (!top) throw new Error(`page.${key} was read before the first page was open`);
	return top.page[key];
};

/** The screen on top, for modules and for the layout around all screens. */
export const page: Page = {
	get url() {
		return read("url");
	},
	get params() {
		return read("params");
	},
	get route() {
		return read("route");
	},
	get status() {
		return read("status");
	},
	get error() {
		return read("error");
	},
	get data() {
		return read("data");
	},
	get form() {
		return read("form");
	},
	get state() {
		return read("state");
	},
	shallow: null,
};

const inProgress = <Key extends keyof Navigation>(key: Key): Navigation[Key] | null =>
	getRouter().navigating.value?.[key] ?? null;

export const navigating = {
	get from() {
		return inProgress("from");
	},
	get to() {
		return inProgress("to");
	},
	get type() {
		return inProgress("type");
	},
	get willUnload() {
		return inProgress("willUnload");
	},
	get delta() {
		return inProgress("delta");
	},
	get complete() {
		return inProgress("complete");
	},
};

/** An installed app changes when the store updates it, not while it runs. */
export const updated = { current: false, check: async () => false };
