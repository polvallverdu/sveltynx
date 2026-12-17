import { expect, test } from "bun:test";
import {
	available,
	Button,
	Host,
	ProgressView,
	TabBar,
	Text,
	Toggle,
} from "../src/web/swift-ui.js";

test("SwiftUI controls require iOS and point to the cross-platform controls", () => {
	expect(available).toBe(false);
	for (const control of [Button, Host, ProgressView, TabBar, Text, Toggle]) {
		expect(control).toThrow("sveltynx add");
	}
});
