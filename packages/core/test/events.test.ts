import { expect, test } from "bun:test";
import { parseEvent } from "../src/events.js";

test.each([
	["tap", "bindEvent", "tap"],
	["bindtap", "bindEvent", "tap"],
	["catchtap", "catchEvent", "tap"],
	["capture-bindtap", "capture-bind", "tap"],
	["capture-catchtap", "capture-catch", "tap"],
	["global-bindtap", "global-bindEvent", "tap"],
	["touchstart", "bindEvent", "touchstart"],
] as const)("reads on%s", (source, type, name) => {
	expect(parseEvent(source)).toEqual({ type, name });
});
