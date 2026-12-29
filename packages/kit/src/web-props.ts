import { WEB_EVENTS } from "sveltynx/elements";

/** `ontap`, `oncatchtap`, `oncapture-bindtap` and Lynx's other ways to name a listener. */
const LYNX_EVENT = /^on(global-|capture-)?(?:(bind|catch)(?=.))?(.+)$/;

/** `isHtml`: on an element such as `<textarea>`, which scrolls as the browser does it. */
export function readEvent(attribute: string, isHtml = false) {
	const [, scope, kind, name = ""] = LYNX_EVENT.exec(attribute) ?? [];
	if (scope === "global-") {
		throw new Error(`"${attribute}" has no counterpart on a website yet`);
	}
	const isOwn = isHtml && name.startsWith("scroll");
	return {
		name,
		stops: kind === "catch",
		webName: `on${(isOwn ? undefined : WEB_EVENTS[name]) ?? name}${scope ? "capture" : ""}`,
	};
}

type Handler = (event: { key?: string; isComposing?: boolean; stopPropagation(): void }) => unknown;

/** What `{@attach ...}` and SvelteKit's remote forms put in a spread, which has a symbol for a name. */
export function attachments(props: Record<string | symbol, unknown> | undefined) {
	const result: Record<string | symbol, unknown> = {};
	for (const key of Object.getOwnPropertySymbols(props ?? {})) result[key] = props?.[key];
	return result as Record<string, unknown>;
}

/**
 * `{...rest}` on an element. What is in it is known only when the page runs, so `to-web.ts` puts
 * this around it. `extra` is what an element that can be tapped needs for a keyboard.
 */
export function webProps(
	props: Record<string, unknown>,
	extra: Record<string, unknown> = {},
	isHtml = false,
): Record<string, unknown> {
	const result = attachments(props);
	for (const [key, value] of Object.entries(props ?? {})) {
		if (key === "alt" && !isHtml) {
			// As `to-web.ts` writes it for a picture.
			if (value) Object.assign(result, { "aria-label": value, role: "img" });
			continue;
		}
		if (!key.startsWith("on") || typeof value !== "function") {
			result[key] = value;
			continue;
		}
		const { name, stops, webName } = readEvent(key, isHtml);
		const handler = value as Handler;
		if (name === "tap") for (const key in extra) result[key] ??= extra[key];
		// For `long-press.ts`.
		if (name === "longpress") result["data-sveltynx-hold"] = "";
		if (name === "confirm") {
			result.onkeydown = ((event) => {
				if (event.key === "Enter" && !event.isComposing) handler(event);
			}) satisfies Handler;
		} else if (stops) {
			result[webName] = ((event) => {
				event.stopPropagation();
				handler(event);
			}) satisfies Handler;
		} else {
			result[webName] = handler;
		}
	}
	return result;
}
