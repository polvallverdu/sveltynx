import type { EventType } from "./papi.js";

export interface LynxEvent {
	type: EventType;
	name: string;
}

const PATTERN = /^(global-|capture-)?(?:(bind|catch)(?=.))?(.+)$/;

/**
 * Reads an event name as Svelte hands it to the renderer, which is the attribute without `on`.
 * `ontap` bubbles, `oncatchtap` stops there, and `oncapture-bindtap`, `oncapture-catchtap` and
 * `onglobal-bindtap` are Lynx's other three kinds.
 */
export function parseEvent(source: string): LynxEvent {
	const [, scope, kind, name] = PATTERN.exec(source) ?? [];
	if (!name) throw new Error(`"on${source}" is not an event`);
	if (scope === "global-") return { type: "global-bindEvent", name };
	if (scope === "capture-") {
		return { type: kind === "catch" ? "capture-catch" : "capture-bind", name };
	}
	return { type: kind === "catch" ? "catchEvent" : "bindEvent", name };
}
