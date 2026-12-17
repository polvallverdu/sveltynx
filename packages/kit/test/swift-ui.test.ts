import { expect, test } from "bun:test";
import { buttonStyle, frame, glassEffect, padding, shapes } from "../src/swift-ui-modifiers.js";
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
	expect(glassEffect({ shape: shapes.roundedRectangle({ cornerRadius: 12 }) })).toEqual({
		type: "glassEffect",
		shape: { shape: "roundedRectangle", cornerRadius: 12 },
	});
});
