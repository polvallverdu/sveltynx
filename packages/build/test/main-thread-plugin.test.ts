import { expect, test } from "bun:test";
import { readConditions } from "../src/main-thread-plugin.js";

const rule = { type: "StyleRule" };
const media = (value: string, rules: object[] = [rule]) => ({
	type: "MediaRule",
	prelude: { value },
	rules,
});

test("only an app with rules for some windows gets the other form of the bundle", () => {
	expect(readConditions({ 0: [rule, { type: "KeyframesRule" }] as never })).toBe(false);
	expect(readConditions({ 0: [rule], 1: [rule, media("(min-width: 640px)")] as never })).toBe(true);
	expect(readConditions({ 0: [{ type: "SupportsRule", rules: [rule] }] as never })).toBe(true);
});

test("a rem in a rule for some windows is the browser's", () => {
	const inner = media("(width<.5em)");
	const outer = media("screen and (min-width: 40rem) and (max-width: 900px)", [inner]);
	readConditions({ 0: [outer] as never });
	expect(outer.prelude.value).toBe("screen and (min-width: 640px) and (max-width: 900px)");
	expect(inner.prelude.value).toBe("(width<8px)");
});
