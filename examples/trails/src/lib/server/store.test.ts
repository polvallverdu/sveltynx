/// <reference types="bun" />
import { afterAll, beforeEach, expect, mock, setSystemTime, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { getPlatformProxy } from "wrangler";
import { DAYS, type PublishedHike } from "../publish.ts";

// Cloudflare's own R2 and D1 on this computer, in memory. Nothing here knows an account.
const folder = fs.mkdtempSync(path.join(os.tmpdir(), "trails-"));
const configPath = path.join(folder, "wrangler.json");
fs.writeFileSync(
	configPath,
	JSON.stringify({
		name: "test",
		compatibility_date: "2026-12-01",
		r2_buckets: [{ binding: "HIKES", bucket_name: "hikes" }],
		d1_databases: [{ binding: "DB", database_name: "hikes", database_id: "hikes" }],
	}),
);
// Another test may have left the clock in the past, where none of this exists yet.
setSystemTime();
const { env, dispose } = await getPlatformProxy<Pick<Env, "HIKES" | "DB">>({
	configPath,
	persist: false,
	remoteBindings: false,
});
const BURSTS = { limit: async () => ({ success: true }) };
mock.module("cloudflare:workers", () => ({ env: { ...env, BURSTS } }));
afterAll(async () => {
	await dispose();
	fs.rmSync(folder, { recursive: true });
});
const { getPhoto, getPublished, publish, report, unpublish } = await import("./store.ts");
const { networkOf, visitorOf, whyNot } = await import("./limits.ts");
const { database } = await import("./database.ts");
const { actions } = await import("../../routes/h/+page.server.ts");

const files = async () => (await env.HIKES.list()).objects.map(({ key }) => key);
const rows = async (table: string) =>
	(await env.DB.prepare(`SELECT * FROM ${table}`).all()).results;
beforeEach(async () => {
	setSystemTime();
	await database();
	await env.DB.batch(
		["hike", "report", "day", "visit"].map((table) => env.DB.prepare(`DELETE FROM ${table}`)),
	);
	for (const key of await files()) await env.HIKES.delete(key);
});

const NAME = "photo-1.jpg";
const hike = (title: string): PublishedHike => ({
	title,
	startedAt: 1,
	simulated: false,
	meters: 100,
	ascent: 0,
	points: [
		[41, 2, 0, 0],
		[41, 2.1, 0, 60],
	],
	photos: [{ name: NAME, caption: "", latitude: 41, longitude: 2 }],
});
const photo = async () => new Uint8Array([0xff, 0xd8, 1]);
const published = async (title: string) => {
	const done = await publish(hike(title), [NAME], photo);
	if (typeof done === "string") throw new Error(done);
	return done;
};
const titleOf = async (id: string) => JSON.parse((await getPublished(id))?.hike ?? "{}").title;

test("only the one who published a hike can change it or take it down", async () => {
	const mine = await published("One");
	const other = await published("Another");
	expect(await titleOf(mine.id)).toBe("One");

	for (const key of ["wrong", "", other.key]) {
		expect(await publish(hike("Not mine"), [NAME], photo, { id: mine.id, key })).toBe("not yours");
		expect(await unpublish(mine.id, key)).toBe(false);
	}
	expect(await titleOf(mine.id)).toBe("One");
	expect(await files()).toHaveLength(4);
	// The website does not know the key either.
	expect(JSON.stringify(await rows("hike"))).not.toContain(mine.key);

	const changed = await publish(hike("Two"), [NAME], photo, mine);
	expect(changed).toMatchObject({ id: mine.id, key: mine.key });
	expect(await titleOf(mine.id)).toBe("Two");
	expect(await files()).toHaveLength(4);
	expect(await unpublish(other.id, other.key)).toBe(true);
	expect(await titleOf(mine.id)).toBe("Two");
});

test("nothing is left of a hike that was taken down", async () => {
	const mine = await published("One");
	await report(mine.id, "somebody", "private");
	expect(await unpublish(mine.id, mine.key)).toBe(true);
	expect(await getPublished(mine.id)).toBeUndefined();
	expect(await getPhoto(mine.id, NAME)).toBeUndefined();
	expect([await files(), await rows("hike"), await rows("report")]).toEqual([[], [], []]);
	expect(await unpublish(mine.id, mine.key)).toBe(false);
});

test("nothing but a hike's photos can be read", async () => {
	const { id } = await published("One");
	const version = (await files())[0]?.split("/")[1];
	expect(await (await getPhoto(id, NAME))?.bytes()).toHaveLength(3);
	for (const name of ["hike.json", "../../package.json", "photo-2.jpg", `../${version}/${NAME}`]) {
		expect(await getPhoto(id, name)).toBeUndefined();
	}
	expect(await getPhoto(`${id}/${version}`, NAME)).toBeUndefined();
	expect(await getPublished("../..")).toBeUndefined();
	expect(await getPublished("%")).toBeUndefined();
});

test("an upload that fails leaves the page as it was, and no files", async () => {
	const names = [NAME, "photo-2.jpg"];
	const second = (what: () => undefined) => async (name: string) =>
		name === NAME ? photo() : what();
	const breaks = () => {
		throw new Error("The connection is gone");
	};
	expect(
		await publish(
			hike("New"),
			names,
			second(() => undefined),
		),
	).toBe("no photo");
	expect(publish(hike("New"), names, second(breaks))).rejects.toThrow("The connection is gone");
	expect(await files()).toEqual([]);
	expect(await rows("hike")).toEqual([]);

	const mine = await published("One");
	const before = await files();
	expect(
		await publish(
			hike("Two"),
			names,
			second(() => undefined),
			mine,
		),
	).toBe("no photo");
	expect(await titleOf(mine.id)).toBe("One");
	expect(await files()).toEqual(before);
	// It was taken down on another phone while the photos were on their way.
	const late = async () => {
		await unpublish(mine.id, mine.key);
		return photo();
	};
	expect(await publish(hike("Two"), [NAME], late, mine)).toBe("not yours");
	expect(await files()).toEqual([]);
});

test("a page is gone after 30 days, and publishing it again starts them anew", async () => {
	const later = (days: number) => setSystemTime(Date.now() + days * 24 * 60 * 60 * 1000);
	const mine = await published("One");
	expect(Math.round((mine.until - Date.now()) / 86_400_000)).toBe(DAYS);
	later(DAYS - 1);
	expect(await titleOf(mine.id)).toBe("One");
	await publish(hike("Two"), [NAME], photo, mine);
	later(DAYS - 1);
	expect(await titleOf(mine.id)).toBe("Two");
	later(2);
	expect(await getPublished(mine.id)).toBeUndefined();
	expect(await getPhoto(mine.id, NAME)).toBeUndefined();
	expect(await publish(hike("Three"), [NAME], photo, mine)).toBe("not yours");
	// The next one who publishes takes its row away. R2 has a rule for the files.
	await published("Another");
	expect(await rows("hike")).toHaveLength(1);
});

test("a page that three visitors report is gone, and its owner can still remove it", async () => {
	const mine = await published("One");
	for (const visitor of ["a", "a", "a", "b"]) {
		expect(await report(mine.id, visitor, "spam")).toBe(true);
	}
	expect(await titleOf(mine.id)).toBe("One");
	await report(mine.id, "c", "private");
	expect(await getPublished(mine.id)).toBeUndefined();
	expect(await getPhoto(mine.id, NAME)).toBeUndefined();
	// To publish it again does not bring it back.
	await publish(hike("Two"), [NAME], photo, mine);
	expect(await getPublished(mine.id)).toBeUndefined();
	expect(await unpublish(mine.id, mine.key)).toBe(true);
	expect(await report("nothing-here", "a", "spam")).toBe(false);
});

test("one visitor gets so many pages a day, and all together so many bytes", async () => {
	const [one, two] = [await visitorOf("192.0.2.1"), await visitorOf("192.0.2.2")];
	expect(await whyNot(one, 2)).toBeUndefined();
	expect(await whyNot(one, 2)).toBeUndefined();
	expect(await whyNot(one, 2)).toMatch(/tomorrow/);
	expect(await whyNot(two, 2)).toBeUndefined();
	await published("One");
	expect(await whyNot(two, 9, 100)).toMatch(/full/);

	// The next day there is a new salt, and nothing of the day before.
	setSystemTime(Date.now() + 24 * 60 * 60 * 1000);
	expect(await visitorOf("192.0.2.1")).not.toBe(one);
	expect(await rows("day")).toHaveLength(1);
	expect(await rows("visit")).toEqual([]);
});

test("a visitor is a network, and its address is not kept", async () => {
	expect(networkOf("192.0.2.1")).toBe("192.0.2.1");
	expect(networkOf("2001:db8:1:2:aaaa::1")).toBe("2001:db8:1:2");
	expect(networkOf("2001:0db8:0001:0002:bbbb:0:0:2")).toBe("2001:db8:1:2");
	expect(networkOf("2001:db8::1")).toBe("2001:db8:0:0");
	expect(networkOf("::1")).toBe("0:0:0:0");
	const visitor = await visitorOf("2001:db8:1:2:aaaa::1");
	expect(await visitorOf("2001:db8:1:2:bbbb::2")).toBe(visitor);
	await whyNot(visitor);
	expect(JSON.stringify([await rows("day"), await rows("visit")])).not.toContain("2001");
});

// Not in the tests with a browser: Cloudflare's server on this computer sometimes breaks off when the
// answer comes before the end of what is sent.
test("refuses a hike that is too large, or of an unknown size, before it reads any of it", async () => {
	for (const headers of [{ "content-length": "17000000" }, {}]) {
		const request = {
			headers: new Headers(headers as Record<string, string>),
			formData: () => {
				throw new Error("It was read");
			},
		};
		const event = { request, getClientAddress: () => "192.0.2.1" };
		const answer = await actions.publish(event as never);
		expect(answer).toMatchObject({ status: 413 });
	}
});
