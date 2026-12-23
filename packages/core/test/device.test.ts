import { expect, test } from "bun:test";

// The background thread's side, with the phone's module behind it.
const phone: Record<string, unknown> = {};
Object.assign(globalThis, { lynx: { __presetData: {} }, NativeModules: { Sveltynx: phone } });

await import("../src/background.js");
const { openSettings } = await import("../src/device/native.js");
const web = await import("../src/device/web.js");

test("opens the settings, and answers when the user is back", async () => {
	let comeBack: ((opened: boolean) => void) | undefined;
	phone.openSettings = (done: typeof comeBack) => {
		comeBack = done;
	};
	let answer: boolean | undefined;
	const done = openSettings().then((opened) => {
		answer = opened;
	});
	await Bun.sleep(5);
	expect(comeBack).toBeFunction();
	expect(answer).toBeUndefined();
	comeBack?.(true);
	await done;
	expect(answer).toBe(true);
});

test("says that the settings did not open", async () => {
	phone.openSettings = (done: (opened: boolean) => void) => done(false);
	expect(await openSettings()).toBe(false);
	// An app that was built before there was this method, and the website.
	delete phone.openSettings;
	expect(await openSettings()).toBe(false);
	expect(await web.openSettings()).toBe(false);
});
