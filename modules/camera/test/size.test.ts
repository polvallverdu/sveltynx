import { expect, test } from "bun:test";
import { sizeWithin } from "../src/size.js";

test("a photo keeps its shape within a size, and never grows", () => {
	expect(sizeWithin(4000, 2250, 1600)).toEqual({ width: 1600, height: 900 });
	expect(sizeWithin(2250, 4000, 1600)).toEqual({ width: 900, height: 1600 });
	expect(sizeWithin(1280, 720, 1600)).toEqual({ width: 1280, height: 720 });
	for (const most of [undefined, 0, -1]) {
		expect(sizeWithin(1280, 720, most)).toEqual({ width: 1280, height: 720 });
	}
});
