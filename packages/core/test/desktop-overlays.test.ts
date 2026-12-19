import { expect, test } from "bun:test";
import { DesktopOverlays } from "../src/desktop-overlays.js";
import { LynxNode } from "../src/node.js";
import "./engine.js";

test("virtual list overlays use current window bounds and hide while recycled", async () => {
	const make = (tag: string) => new LynxNode("element", tag, __CreateElement(tag, 0));
	const page = make("page");
	const list = make("list");
	const row = make("list-item");
	const button = make("desktop-control");
	list.linkBefore(page, null);
	row.linkBefore(list, null);
	button.linkBefore(row, null);
	const clip = { left: 12, top: 30, width: 300, height: 160 };
	let frame = { left: 20, top: 130, width: 80, height: 28 };
	let geometry: Record<string, unknown> | undefined;
	const host = Object.assign(globalThis, {
		__InvokeUIMethod: ((element, method, params, reply) => {
			if (method === "boundingClientRect") {
				reply({ code: 0, data: element === list.native ? clip : frame });
			} else {
				expect(method).toBe("setScrollGeometry");
				geometry = params;
				reply({ code: 0, data: null });
			}
		}) as typeof __InvokeUIMethod,
	});

	try {
		const overlays = new DesktopOverlays(new Set([button.data]), page, () => {});
		overlays.listRow(row, true);
		overlays.afterLayout();
		await Bun.sleep(0);
		expect(geometry).toEqual({ ...clip, x: 0, y: 0, frame });
		frame = { ...frame, top: 55 };
		overlays.scroll(list, { scrollLeft: 0, scrollTop: 75 });
		await Bun.sleep(0);
		expect(geometry).toEqual({ ...clip, x: 0, y: 0, frame });

		overlays.listRow(row, false);
		overlays.afterLayout();
		await Bun.sleep(0);
		expect(geometry).toEqual({ ...clip, x: 0, y: 0, hidden: true });

		frame = { ...frame, top: 112 };
		overlays.listRow(row, true);
		overlays.afterLayout();
		await Bun.sleep(0);
		expect(geometry).toEqual({ ...clip, x: 0, y: 0, frame });
	} finally {
		Reflect.deleteProperty(host, "__InvokeUIMethod");
	}
});
