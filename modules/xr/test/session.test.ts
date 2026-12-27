import { describe, expect, test } from "bun:test";
import { projectionOf, Sessions, stereoOf } from "../src/session.js";

function fake() {
	const calls: string[] = [];
	let fail: string | undefined;
	const sessions = new Sessions<string>({
		open: async (token, what, projection, stereo) => {
			calls.push(`open ${token} ${what} ${projection} ${stereo}`);
			if (fail) throw new Error(fail);
		},
		update: (token, projection, stereo) => calls.push(`update ${token} ${projection} ${stereo}`),
		close: (token) => calls.push(`close ${token}`),
	});
	return { sessions, calls, failNext: (message: string) => (fail = message) };
}

function events() {
	const told: string[] = [];
	return {
		told,
		closed: () => told.push("closed"),
		failed: (message: string) => told.push(`failed ${message}`),
	};
}

describe("Sessions", () => {
	test("opens, updates and closes one", () => {
		const { sessions, calls } = fake();
		const one = events();
		const session = sessions.open("film", "360", "top-bottom", one);
		expect(sessions.isImmersive).toBe(true);
		session.update("180", "side-by-side");
		session.close();
		expect(sessions.isImmersive).toBe(false);
		expect(calls).toEqual(["open 1 film 360 top-bottom", "update 1 180 side-by-side", "close 1"]);
		// Closed from the page: nothing is told back.
		expect(one.told).toEqual([]);
	});

	test("a newer one closes the one before as if the user had", () => {
		const { sessions, calls } = fake();
		const first = events();
		const second = events();
		const a = sessions.open("a", "flat", "mono", first);
		sessions.open("b", "360", "mono", second);
		expect(first.told).toEqual(["closed"]);
		// The first one's component closes it on being told: that does nothing now.
		a.close();
		a.update("180", "mono");
		expect(calls).toEqual(["open 1 a flat mono", "open 2 b 360 mono"]);
		expect(sessions.isImmersive).toBe(true);
	});

	test("the user leaving tells the one open, and only once", () => {
		const { sessions } = fake();
		const one = events();
		sessions.open("a", "360", "mono", one);
		sessions.ended(1);
		sessions.ended(1);
		sessions.ended(7);
		expect(one.told).toEqual(["closed"]);
		expect(sessions.isImmersive).toBe(false);
	});

	test("a native error is told as failed", async () => {
		const { sessions, failNext } = fake();
		failNext("No space");
		const one = events();
		sessions.open("a", "360", "mono", one);
		await Bun.sleep(0);
		expect(one.told).toEqual(["failed No space"]);
		expect(sessions.isImmersive).toBe(false);
		sessions.open("b", "360", "mono", events());
		sessions.ended(2, "It broke");
		expect(sessions.isImmersive).toBe(false);
	});

	test("watch hears isImmersive change", () => {
		const { sessions } = fake();
		const heard: boolean[] = [];
		const stop = sessions.watch((immersive) => heard.push(immersive));
		const a = sessions.open("a", "flat", "mono", events());
		sessions.open("b", "flat", "mono", events());
		a.close();
		sessions.ended(2);
		stop();
		sessions.open("c", "flat", "mono", events());
		expect(heard).toEqual([true, false]);
	});
});

describe("projection and stereo", () => {
	test("default to flat and mono", () => {
		expect(projectionOf(undefined)).toBe("flat");
		expect(stereoOf(null)).toBe("mono");
		expect(projectionOf("180")).toBe("180");
		expect(stereoOf("top-bottom")).toBe("top-bottom");
	});

	test("name the ones there are", () => {
		expect(() => projectionOf("270")).toThrow('"flat", "180" or "360"');
		expect(() => stereoOf("over-under")).toThrow('"mono", "side-by-side" or "top-bottom"');
	});
});
