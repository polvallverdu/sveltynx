import type { WebViewSourceHtml } from "./types.js";

/** Marks the messages between the app and an `html` page on the web. */
export const SHIM_KEY = "sveltynxWebView";

/**
 * What a sandboxed `<iframe>` gets: `window.ReactNativeWebView`, as on the phones, and a listener
 * that does for the app what it cannot do itself across the sandbox.
 */
const SHIM = `(function () {
	var key = ${JSON.stringify(SHIM_KEY)};
	window.ReactNativeWebView = {
		postMessage: function (data) {
			var message = {};
			message[key] = String(data);
			window.parent.postMessage(message, "*");
		}
	};
	window.addEventListener("message", function (event) {
		if (event.source !== window.parent || !event.data || typeof event.data !== "object") return;
		var order = event.data[key];
		if (!order) return;
		event.stopImmediatePropagation();
		if (order.back) history.back();
		else if (order.forward) history.forward();
		else if (typeof order.script === "string") (0, eval)(order.script);
		else if (typeof order.data === "string")
			window.dispatchEvent(new MessageEvent("message", { data: order.data }));
	}, true);
})();`;

const script = (code: string) => `<script>${code.replaceAll("</script", "<\\/script")}</script>`;

/** The `srcdoc` of an `html` source, with the scripts the phones would inject. */
export function htmlDocument(
	source: WebViewSourceHtml,
	injected: { before?: string; after?: string },
): string {
	const head = [
		source.baseUrl ? `<base href="${source.baseUrl.replace(/"/g, "&quot;")}">` : "",
		script(SHIM),
		injected.before ? script(injected.before) : "",
	].join("");
	const after = injected.after
		? script(`addEventListener("load",function(){\n${injected.after}\n});`)
		: "";
	// After the doctype and `<head>`, so the page keeps its standards mode.
	const start = [/<head(\s[^>]*)?>/i, /<html(\s[^>]*)?>/i, /<!doctype[^>]*>/i]
		.map((tag) => tag.exec(source.html))
		.find(Boolean);
	const at = start ? start.index + start[0].length : 0;
	return `${source.html.slice(0, at)}${head}${source.html.slice(at)}${after}`;
}
