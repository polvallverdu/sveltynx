import { expect, test } from "bun:test";
import { stepOf, stepsIn, valueAt } from "../src/slider.js";

test("counts steps as a browser does", () => {
	expect(stepsIn({ min: 0, max: 100, step: 1 })).toBe(100);
	expect(stepsIn({ min: 0, max: 0.3, step: 0.1 })).toBe(3);
	expect(stepsIn({ min: 0, max: 10, step: 3 })).toBe(3);
	expect(stepsIn({ min: 5, max: 5, step: 1 })).toBe(0);
	expect(stepsIn({ min: 9, max: 5, step: 1 })).toBe(0);
	expect(() => stepsIn({ min: 0, max: 1, step: 0 })).toThrow("more than 0");
});

test("gives each value without what computers add to it", () => {
	const range = { min: 0.1, max: 1, step: 0.1 };
	expect([0, 1, 2, 5, 9].map((step) => valueAt(step, range))).toEqual([0.1, 0.2, 0.3, 0.6, 1]);
	expect(valueAt(3, { min: 0, max: 1, step: 1e-7 })).toBe(3e-7);
	expect(valueAt(2, { min: -20, max: 40, step: 5 })).toBe(-10);
	for (let step = 0; step <= 9; step++) expect(stepOf(valueAt(step, range), range)).toBe(step);
});

test("takes a value that is none of the steps to the nearest one", () => {
	const range = { min: 0, max: 10, step: 3 };
	expect([-5, 4, 5, 10, 99].map((value) => stepOf(value, range))).toEqual([0, 1, 2, 3, 3]);
	expect(stepOf(Number.NaN, range)).toBe(0);
});
