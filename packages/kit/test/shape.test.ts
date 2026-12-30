import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { gridOf } from "../src/viewbox.js";

test("a shape's grid is the size in its viewBox", () => {
	expect(gridOf("0 0 100 40")).toEqual([100, 40]);
	expect(gridOf("0,0, 320.5 ,96")).toEqual([320.5, 96]);
	for (const wrong of ["", "0 0 100", "0 0 100,", "10 0 100 40", "0 0 -1 40", "0 0 a b"]) {
		expect(() => gridOf(wrong)).toThrow("viewBox");
	}
});

test("a grid without a width or a height is no error", () => {
	expect(gridOf("0 0 0 40")).toEqual([0, 40]);
	expect(gridOf("0 0 100 0")).toEqual([100, 0]);
	expect(gridOf("0 0 0 0")).toEqual([0, 0]);
});

test("the phone's shape reads the attributes that Android and iOS know", () => {
	const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
	const shape = read("../src/native/Shape.svelte");
	const android = read("../../android/src/main/kotlin/dev/sveltynx/Icon.kt");
	const ios = read("../../ios/Sources/Sveltynx/Icon.swift");
	for (const name of ["path", "grid-width", "grid-height", "line", "filled"]) {
		expect(shape).toContain(`${name}={`);
		expect(android).toContain(`@LynxProp(name = "${name}")`);
		expect(ios).toContain(`["${name}", `);
	}
});
