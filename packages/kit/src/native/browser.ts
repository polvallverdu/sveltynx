import { getRouter } from "./router.js";

/** The parts of `history` and `location` that mean something in an app. */
export const history = {
	back: (): void => getRouter().back(),
	get length(): number {
		const router = getRouter();
		return router.stack(router.active.value).length;
	},
	get state() {
		return getRouter().top?.state.value ?? null;
	},
};

const url = () => getRouter().resolve("");

export const location = {
	get href() {
		return url().href;
	},
	set href(href: string) {
		void getRouter().goto(href);
	},
	get origin() {
		return url().origin;
	},
	get host() {
		return url().host;
	},
	get pathname() {
		return url().pathname;
	},
	get search() {
		return url().search;
	},
	get hash() {
		return url().hash;
	},
	assign: (href: string): void => void getRouter().goto(href),
	replace: (href: string): void => void getRouter().goto(href, { replaceState: true }),
	reload: (): void => void getRouter().refresh(() => true, true),
	toString: (): string => url().href,
};
