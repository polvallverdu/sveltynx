import { expect, test } from "bun:test";

const { device, onActiveChange } = await import("../src/device/native.js");
const { updateGlobalProps } = await import("../src/shell.js");

/** A browser's tab, which `web.ts` looks for when it loads. */
const tab = Object.assign(new EventTarget(), {
	visibilityState: "visible",
	documentElement: { classList: { toggle() {} } },
});
Object.assign(globalThis, {
	document: tab,
	localStorage: { getItem: () => null, setItem() {} },
	matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
});
const web = await import("../src/device/web.js");

test("an app that the phone tells nothing is active", () => {
	expect(device.isActive).toBe(true);
	updateGlobalProps({ keyboard: true });
	expect(device.isActive).toBe(true);
});

test("tells each change once, until it is stopped", () => {
	const heard: boolean[] = [];
	const stop = onActiveChange((isActive) => {
		expect(device.isActive).toBe(isActive);
		heard.push(isActive);
	});
	updateGlobalProps({ isActive: true });
	updateGlobalProps({ isActive: false });
	// All of the phone's news comes again when one of them changes.
	updateGlobalProps({ isActive: false, keyboard: false });
	updateGlobalProps({ keyboard: true });
	updateGlobalProps({ isActive: true });
	stop();
	updateGlobalProps({ isActive: false });
	expect(heard).toEqual([false, true]);
	expect(device.isActive).toBe(false);
	updateGlobalProps({ isActive: true });
});

test("takes iOS's numbers for booleans", () => {
	const heard: boolean[] = [];
	const stop = onActiveChange((isActive) => heard.push(isActive));
	updateGlobalProps({ isActive: 0 as never });
	updateGlobalProps({ isActive: 1 as never });
	stop();
	expect(heard).toEqual([false, true]);
});

test("one function can listen twice, and one that throws does not stop the others", () => {
	const { error } = console;
	console.error = () => {};
	const heard: boolean[] = [];
	const listener = (isActive: boolean) => heard.push(isActive);
	const stops = [
		onActiveChange(() => {
			throw new Error("as it should");
		}),
		onActiveChange(listener),
		onActiveChange(listener),
	];
	updateGlobalProps({ isActive: false });
	stops[1]?.();
	updateGlobalProps({ isActive: true });
	stops[2]?.();
	console.error = error;
	expect(heard).toEqual([false, false, true]);
	stops[0]?.();
});

test("on the website it is whether the tab shows", () => {
	const heard: boolean[] = [];
	const show = (visibilityState: string) => {
		tab.visibilityState = visibilityState;
		tab.dispatchEvent(new Event("visibilitychange"));
	};
	expect(web.device.isActive).toBe(true);
	const stop = web.onActiveChange((isActive) => heard.push(isActive));
	show("hidden");
	expect(web.device.isActive).toBe(false);
	show("visible");
	stop();
	show("hidden");
	expect(heard).toEqual([false, true]);
});
