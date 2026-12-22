import { expect, test } from "bun:test";
import { isHardToRead } from "../src/contrast.js";

test("finds colors that cannot be read on each other", () => {
	expect(isHardToRead("rgb(255, 203, 5)", "rgb(255, 255, 255)")).toBe(true);
	expect(isHardToRead("rgb(255, 203, 5)", "rgb(26, 32, 29)")).toBe(false);
	expect(isHardToRead("rgb(194, 65, 12)", "rgb(255, 255, 255)")).toBe(false);
	expect(isHardToRead("oklch(0.9 0.1 90)", "rgb(255, 255, 255)")).toBe(false);
});
