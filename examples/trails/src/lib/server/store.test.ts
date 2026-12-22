/// <reference types="bun" />
import { afterAll, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { PublishedHike } from "../publish.ts";

const folder = fs.mkdtempSync(path.join(os.tmpdir(), "trails-"));
process.env.DATA_DIR = folder;
afterAll(() => fs.rmSync(folder, { recursive: true }));
const { getPhoto, getPublished, publish, unpublish } = await import("./store.ts");

const hike = (title: string): PublishedHike => ({
	title,
	startedAt: 1,
	simulated: false,
	points: [
		[41, 2, 0, 0],
		[41, 2.1, 0, 60],
	],
	photos: [{ name: "photo-1.jpg", caption: "", latitude: 41, longitude: 2 }],
});
const photos = new Map([["photo-1.jpg", new Uint8Array([0xff, 0xd8, 1])]]);

test("only the one who published a hike can change it or take it down", async () => {
	const mine = await publish(hike("One"), photos);
	if (!mine) throw new Error("It was not published");
	expect((await getPublished(mine.id))?.title).toBe("One");

	expect(await publish(hike("Not mine"), photos, { id: mine.id, key: "wrong" })).toBeUndefined();
	expect(await unpublish(mine.id, "")).toBe(false);
	expect((await getPublished(mine.id))?.title).toBe("One");
	// The website does not know the key either.
	expect(fs.readFileSync(path.join(folder, mine.id, "hike.json"), "utf8")).not.toContain(mine.key);

	expect(await publish(hike("Two"), photos, mine)).toEqual(mine);
	expect((await getPublished(mine.id))?.title).toBe("Two");
	expect(await unpublish(mine.id, mine.key)).toBe(true);
	expect(await getPublished(mine.id)).toBeUndefined();
	expect(fs.readdirSync(folder)).toEqual([]);
});

test("nothing but a hike's photos can be read", async () => {
	const { id } = (await publish(hike("One"), photos)) ?? { id: "" };
	expect(await getPhoto(id, "photo-1.jpg")).toHaveLength(3);
	for (const name of ["hike.json", "../../package.json", "photo-2.jpg"]) {
		expect(await getPhoto(id, name)).toBeUndefined();
	}
	expect(await getPublished("../..")).toBeUndefined();
});
