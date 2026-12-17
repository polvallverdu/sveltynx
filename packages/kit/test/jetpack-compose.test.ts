import { expect, test } from "bun:test";
import {
	background,
	clickable,
	padding,
	shapes,
	size,
	weight,
} from "../src/jetpack-compose-modifiers.js";
import * as compose from "../src/web/jetpack-compose.js";

test("Compose views require Android and point to the cross-platform controls", () => {
	const { available, isDynamicColorAvailable, MaterialTheme, ...views } = compose;
	expect(available).toBe(false);
	expect(isDynamicColorAvailable()).toBe(false);
	expect(MaterialTheme).toBeDefined();
	expect(Object.keys(views)).toContain("Host");
	for (const view of Object.values(views)) expect(view).toThrow("@sveltynx/kit/ui");
});

test("modifiers describe what Compose applies", () => {
	expect(padding(16)).toEqual({ type: "padding", all: 16 });
	expect(padding({ horizontal: 16 })).toEqual({ type: "padding", horizontal: 16 });
	expect(size(40)).toEqual({ type: "size", width: 40, height: 40 });
	expect(weight()).toEqual({ type: "weight", value: 1, fill: true });
	expect(background("primaryContainer", shapes.roundedCorner(12))).toEqual({
		type: "background",
		color: "primaryContainer",
		shape: { type: "roundedCorner", radius: 12 },
	});
	const handler = () => {};
	expect(clickable(handler)).toEqual({ type: "clickable", handler });
});
