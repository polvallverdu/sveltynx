import { WEB_EVENTS } from "sveltynx/elements";

/** `ontap`, `oncatchtap`, `oncapture-bindtap` and Lynx's other ways to name a listener. */
const LYNX_EVENT = /^on(global-|capture-)?(?:(bind|catch)(?=.))?(.+)$/;

export function readEvent(attribute: string) {
	const [, scope, kind, name = ""] = LYNX_EVENT.exec(attribute) ?? [];
	if (scope === "global-") {
		throw new Error(`"${attribute}" has no counterpart on a website yet`);
	}
	return {
		name,
		stops: kind === "catch",
		webName: `on${WEB_EVENTS[name] ?? name}${scope ? "capture" : ""}`,
	};
}

type Handler = (event: { key?: string; isComposing?: boolean; stopPropagation(): void }) => unknown;

/**
 * `{...rest}` on an element. What is in it is known only when the page runs, so `to-web.ts` puts
 * this around it. `extra` is what an element that can be tapped needs for a keyboard.
 */
export function webProps(
	props: Record<string, unknown>,
	extra: Record<string, unknown> = {},
): Record<string, unknown> {
	const result: Record<string, unknown> = {};
	for (const [key, value] of Object.entries(props ?? {})) {
		if (!key.startsWith("on") || typeof value !== "function") {
			result[key] = value;
			continue;
		}
		const { name, stops, webName } = readEvent(key);
		const handler = value as Handler;
		if (name === "tap") for (const key in extra) result[key] ??= extra[key];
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
