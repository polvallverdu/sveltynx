import { expect, test } from "bun:test";
import devices from "../src/tailwind.js";

test("adds the variants for TVs and headsets", () => {
	const variants: Record<string, string> = {};
	devices({ addVariant: (name, selector) => (variants[name] = selector) });
	expect(variants).toEqual({ tv: ".tv &", headset: ".headset &" });
});
