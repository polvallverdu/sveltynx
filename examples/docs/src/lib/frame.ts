import { theme } from "sveltynx/device";

/** What the docs page sends to an example. Only pages of the same site are listened to. */
export type Message =
	| { type: "sveltynx:scheme"; scheme: "light" | "dark" }
	| { type: "sveltynx:theme"; css: string }
	| { type: "sveltynx:code"; code: string };

/** Follows the docs page: its light or dark scheme, the theme editor's values, and the size it needs. */
export function followParent(onCode: (code: string) => void): () => void {
	const scheme = new URLSearchParams(location.search).get("scheme");
	if (scheme === "light" || scheme === "dark") theme.choice = scheme;
	if (parent === window) return () => {};

	const onMessage = (event: MessageEvent<Message>) => {
		if (event.origin !== location.origin || event.source !== parent) return;
		const message = event.data;
		if (message?.type === "sveltynx:scheme") theme.choice = message.scheme;
		if (message?.type === "sveltynx:code") onCode(message.code);
		if (message?.type === "sveltynx:theme") {
			let style = document.getElementById("sveltynx-theme");
			if (!style) {
				style = document.createElement("style");
				style.id = "sveltynx-theme";
				document.head.append(style);
			}
			style.textContent = message.css;
		}
	};
	addEventListener("message", onMessage);

	// The page makes the frame as tall as the example, so it never scrolls inside.
	let last = 0;
	const tell = () => {
		const height = Math.ceil(document.documentElement.getBoundingClientRect().height);
		if (height === last) return;
		last = height;
		parent.postMessage({ type: "sveltynx:height", height }, location.origin);
	};
	const observer = new ResizeObserver(tell);
	observer.observe(document.documentElement);
	parent.postMessage({ type: "sveltynx:ready" }, location.origin);
	return () => {
		removeEventListener("message", onMessage);
		observer.disconnect();
	};
}
