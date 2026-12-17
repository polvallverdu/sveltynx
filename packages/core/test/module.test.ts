import { expect, test } from "bun:test";
import "./engine.js";

const { elementId } = await import("../src/module.js");
const { LynxNode } = await import("../src/node.js");

test("gives the number of an element, and of the one an event is on", () => {
	const node = new LynxNode("element", "view", __CreateView(0));
	const id = __GetElementUniqueID(node.native as never);
	expect(elementId(node)).toBe(id);
	expect(elementId({ currentTarget: node })).toBe(id);
	expect(elementId({ currentTarget: { uid: 7 } })).toBe(7);
});

test("refuses what is no element", () => {
	expect(() => elementId(new LynxNode("comment", ""))).toThrow("neither");
	expect(() => elementId({})).toThrow("neither");
});
