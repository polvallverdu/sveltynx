import { expect, test } from "bun:test";

// A TV: the app says so before the page starts.
Object.assign(globalThis, {
	lynx: { __presetData: {}, __globalProps: { platform: "android", isTV: true } },
	NativeModules: { Sveltynx: {} },
});

const { device } = await import("../src/device/native.js");
const web = await import("../src/device/web.js");
const { pageClasses } = await import("../src/shell.js");

test("says whether it is a TV or a headset", () => {
	expect(device.isTV).toBe(true);
	expect(device.isHeadset).toBe(false);
	// The website and the server never are.
	expect(web.device.isTV).toBe(false);
	expect(web.device.isHeadset).toBe(false);
});

test("the page has a class for a TV and for a headset", () => {
	expect(pageClasses({ colorScheme: "dark", isTV: true })).toBe("dark tv");
	expect(pageClasses({ isHeadset: true })).toBe("light headset");
	expect(pageClasses({ colorScheme: "light", platform: "android" })).toBe("light");
	expect(pageClasses({ colorScheme: "dark", platform: "desktop", desktopOs: "windows" })).toBe(
		"dark desktop windows windows-dark",
	);
});
