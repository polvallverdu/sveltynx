import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import {
	buttonStyle,
	contentShape,
	frame,
	glassEffect,
	padding,
	shapes,
} from "../src/swift-ui-modifiers.js";
import * as swiftUI from "../src/web/swift-ui.js";

test("SwiftUI views require iOS and point to the cross-platform controls", () => {
	const { available, ...views } = swiftUI;
	expect(available).toBe(false);
	expect(Object.keys(views)).toContain("Host");
	for (const view of Object.values(views)) expect(view).toThrow("@sveltynx/kit/ui");
});

test("modifiers describe what SwiftUI applies", () => {
	expect(padding()).toEqual({ type: "padding" });
	expect(padding({ horizontal: 16 })).toEqual({ type: "padding", horizontal: 16 });
	expect(buttonStyle("glass")).toEqual({ type: "buttonStyle", value: "glass" });
	expect(frame({ maxWidth: Number.POSITIVE_INFINITY })).toEqual({
		type: "frame",
		maxWidth: "infinity",
	});
	expect(contentShape(shapes.rectangle())).toEqual({ type: "contentShape", shape: "rectangle" });
	expect(glassEffect({ shape: shapes.roundedRectangle({ cornerRadius: 12 }) })).toEqual({
		type: "glassEffect",
		shape: { shape: "roundedRectangle", cornerRadius: 12 },
	});
});

test("each modifier has its case in Swift", () => {
	const swift = readFileSync(
		new URL("../../ios/Sources/Sveltynx/SwiftUIModifiers.swift", import.meta.url),
		"utf8",
	);
	const source = readFileSync(new URL("../src/swift-ui-modifiers.ts", import.meta.url), "utf8");
	const names = [...source.matchAll(/modifier\(\s*"(\w+)"/g)].map(([, name]) => name);
	expect(names).toContain("contentShape");
	for (const name of names) expect(swift).toContain(`case "${name}"`);
});
