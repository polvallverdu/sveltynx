import type { WebBrowserWindowFeatures } from "./types.js";

/** What the page in the popup has to know. It cannot ask, as it may not know who opened it. */
export interface Session {
	redirect: string;
	state: string | null;
	startedAt: number;
}

/** Whether the address ends this login. */
export function isAnswer(
	address: string,
	session: Pick<Session, "redirect" | "state">,
	skipRedirectCheck = false,
): boolean {
	const found = new URL(address);
	const wanted = new URL(session.redirect, address);
	const place = ({ origin, pathname }: URL) => origin + pathname.replace(/\/$/, "");
	if (!skipRedirectCheck && place(found) !== place(wanted)) return false;
	if (session.state === null) return true;
	const state =
		found.searchParams.get("state") ?? new URLSearchParams(found.hash.slice(1)).get("state");
	return state === session.state;
}

/** The text that `window.open` takes. Without a size, a browser would open a tab. */
export function features(given: string | WebBrowserWindowFeatures = {}): string {
	const wanted: WebBrowserWindowFeatures =
		typeof given === "string"
			? Object.fromEntries(
					given.split(",").flatMap((pair) => {
						const [key, value = "yes"] = pair.trim().split("=");
						return key ? [[key, value]] : [];
					}),
				)
			: given;
	const { width = 500, height = 650 } = wanted;
	const screen = typeof window === "undefined" ? { width: 0, height: 0 } : window.screen;
	const all: WebBrowserWindowFeatures = {
		popup: true,
		left: Math.max(0, Math.round((screen.width - Number(width)) / 2)),
		top: Math.max(0, Math.round((screen.height - Number(height)) / 2)),
		...wanted,
		width,
		height,
	};
	return Object.entries(all)
		.map(([key, value]) => `${key}=${value === true ? "yes" : value === false ? "no" : value}`)
		.join(",");
}
