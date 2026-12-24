import { expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { bucket, database } from "../../../test/d1.ts";
import type { Change } from "../note-schema.ts";
import { clean } from "./clean.ts";
import { handOver } from "./hand-over.ts";
import { count, DAY } from "./limits.ts";
import { forget, list, read, search } from "./notes.ts";
import { keep, open, removeAll } from "./pictures.ts";
import { save } from "./save.ts";
import { label, note, session, user } from "./schema.ts";
import { addStarters } from "./starters.ts";

const uuid = () => crypto.randomUUID();
const change = (id: string, body: string, more: Partial<Change> = {}): Change => ({
	id,
	base: 0,
	edit: uuid(),
	sent: [],
	at: Date.now(),
	text: { title: "", body },
	...more,
});
const images = {
	input: () => ({
		transform: () => ({
			output: async () => ({ response: () => new Response(new Uint8Array(1000)) }),
		}),
	}),
	info: async () => ({ width: 800, height: 600, format: "image/webp", fileSize: 1000 }),
} as never;
const photo = () => new File([new Uint8Array(10)], "a.jpg", { type: "image/jpeg" });

test("nobody reads, finds, changes or deletes the note of another", async () => {
	const { db, add } = database();
	const [ana, bob] = [await add("ana"), await add("bob")];
	const id = uuid();
	await save(db, ana, change(id, "my secret garden"));

	expect(await read(db, bob, id)).toBeNull();
	expect(await list(db, bob, { place: "notes" })).toEqual([]);
	expect(await search(db, bob, "secret")).toEqual([]);
	expect(save(db, bob, change(id, "mine now", { base: 1 }))).rejects.toThrow("no such note");
	await db.update(note).set({ place: "bin" }).where(eq(note.id, id));
	await forget(db, bob, id);
	await forget(db, bob);
	expect((await read(db, ana, id))?.body).toBe("my secret garden");
	expect((await search(db, ana, "secret")).map((row) => row.id)).toEqual([id]);
	await forget(db, ana, id);
	expect(await read(db, ana, id)).toBeNull();
});

test("a label or a picture of another does not get on a note", async () => {
	const { db, add } = database();
	const [ana, bob] = [await add("ana"), await add("bob")];
	const files = bucket();
	const [hers, his] = [uuid(), uuid()];
	await db.insert(label).values({ id: hers, userId: ana.id, name: "Home", color: 1 });
	await db.insert(label).values({ id: his, userId: bob.id, name: "Home", color: 1 });
	const id = uuid();
	await save(db, bob, change(id, "x", { labels: [hers, his] }));
	expect((await read(db, bob, id))?.labels).toEqual([his]);
	expect(await list(db, bob, { place: "notes", label: his })).toHaveLength(1);
	expect(await list(db, bob, { place: "notes", label: hers })).toHaveLength(0);

	const picture = await keep(db, { bucket: files, images }, ana, photo());
	expect(await open(db, { bucket: files }, ana, picture.id, true)).not.toBeNull();
	expect(await open(db, { bucket: files }, bob, picture.id, true)).toBeNull();
	// Writing her picture into his note does not show it to him either.
	await save(db, bob, change(uuid(), `![800x600](/pictures/${picture.id})`));
	expect(await open(db, { bucket: files }, bob, picture.id, false)).toBeNull();
});

test("two devices that write in one note both keep their text", async () => {
	const { db, add } = database();
	const ana = await add("ana");
	const id = uuid();
	await save(db, ana, change(id, "start"));
	expect(await save(db, ana, change(id, "from the phone", { base: 1 }))).toMatchObject({
		id,
		version: 2,
	});
	const late = change(id, "from the tablet", { base: 1 });
	const twin = await save(db, ana, late);
	expect(twin).toEqual({ id: late.edit, version: 1, twinOf: id });
	expect((await read(db, ana, id))?.body).toBe("from the phone");
	expect((await read(db, ana, twin.id))?.body).toBe("from the tablet");
	// The same request again, as the answer did not arrive, makes no third note.
	expect(await save(db, ana, late)).toEqual(twin);
	// Nor does one with more text in it.
	const more = change(id, "from the tablet, and more", { base: 1, sent: [late.edit] });
	expect(await save(db, ana, more)).toEqual({ ...twin, version: 2 });
	expect(await list(db, ana, { place: "notes" })).toHaveLength(2);
});

test("a device that got no answer does not conflict with itself", async () => {
	const { db, add } = database();
	const ana = await add("ana");
	const id = uuid();
	const first = change(id, "a");
	await save(db, ana, first);
	const second = change(id, "ab", { sent: [first.edit] });
	expect(await save(db, ana, second)).toEqual({ id, version: 2, twinOf: null });
	const third = change(id, "abc", { sent: [first.edit, second.edit] });
	expect(await save(db, ana, third)).toEqual({ id, version: 3, twinOf: null });
	expect(await list(db, ana, { place: "notes" })).toHaveLength(1);
});

test("the same text on two devices is no conflict, and a label does not change the text", async () => {
	const { db, add } = database();
	const ana = await add("ana");
	const id = uuid();
	await save(db, ana, change(id, "a"));
	await save(db, ana, change(id, "b", { base: 1 }));
	expect(await save(db, ana, change(id, "b", { base: 1 }))).toMatchObject({ id, version: 2 });
	await save(db, ana, change(id, "", { base: 1, text: undefined, pinned: true }));
	expect(await read(db, ana, id)).toMatchObject({ body: "b", pinned: true, version: 2 });
});

test("ten requests at once leave every text somewhere", async () => {
	const { db, add } = database();
	const ana = await add("ana");
	const id = uuid();
	await Promise.all(
		Array.from({ length: 10 }, (_, index) => save(db, ana, change(id, `text ${index}`))),
	);
	const rows = await list(db, ana, { place: "notes" });
	expect(rows.map((row) => row.title).sort()).toEqual(
		Array.from({ length: 10 }, (_, index) => `text ${index}`),
	);
});

test("writing in a note that was deleted elsewhere brings it back", async () => {
	const { db, add } = database();
	const ana = await add("ana");
	const id = uuid();
	await save(db, ana, change(id, "a"));
	await save(db, ana, change(id, "", { text: undefined, place: "bin" }));
	await save(db, ana, change(id, "b", { base: 1 }));
	expect(await read(db, ana, id)).toMatchObject({ body: "b", place: "notes" });
	await save(db, ana, change(id, "", { text: undefined, place: "bin" }));
	await forget(db, ana);
	// Only its place changed, so there is nothing to bring back.
	await save(db, ana, change(id, "", { base: 2, text: undefined, place: "notes" }));
	expect(await read(db, ana, id)).toBeNull();
	await save(db, ana, change(id, "c", { base: 2 }));
	expect((await read(db, ana, id))?.body).toBe("c");
});

test("search finds beginnings, accents and all words, in every place, and takes any text", async () => {
	const { db, add } = database();
	const ana = await add("ana");
	const [cafe, list_] = [uuid(), uuid()];
	await save(db, ana, change(cafe, "Café in the old town", { place: "archive" }));
	await save(
		db,
		ana,
		change(list_, "- [ ] coffee beans\n- [x] milk", {
			text: { title: "Shopping", body: "- [ ] coffee beans\n- [x] milk" },
		}),
	);
	const ids = async (text: string) => (await search(db, ana, text)).map((row) => row.id);
	expect(await ids("cafe")).toEqual([cafe]);
	expect(await ids("town caf")).toEqual([cafe]);
	expect(await ids("shop milk")).toEqual([list_]);
	expect(await ids("milk town")).toEqual([]);
	const [found] = await search(db, ana, "bean");
	expect(found?.parts).toEqual([
		{ text: "coffee ", isMatch: false },
		{ text: "beans", isMatch: true },
		{ text: " milk", isMatch: false },
	]);
	for (const text of [
		'"',
		"a OR",
		"userId : bob",
		"*",
		"NEAR(",
		"'; DROP TABLE note; --",
		"",
		"💛",
	]) {
		expect(Array.isArray(await search(db, ana, text))).toBe(true);
	}
	// The words follow the text.
	await save(db, ana, change(cafe, "Tea house", { base: 1 }));
	expect(await ids("cafe")).toEqual([]);
	expect(await ids("tea")).toEqual([cafe]);
});

test("a list comes in parts, with the pinned ones first and none twice", async () => {
	const { db, add } = database();
	const ana = await add("ana");
	for (let index = 0; index < 120; index++) {
		await save(
			db,
			ana,
			change(uuid(), `${index}`, { at: 1000 + Math.floor(index / 3), pinned: index % 40 === 0 }),
		);
	}
	const seen: string[] = [];
	for (let after: Awaited<ReturnType<typeof list>>[number] | undefined; ; ) {
		const rows = await list(db, ana, { place: "notes", after });
		seen.push(...rows.map((row) => row.title));
		after = rows.at(-1);
		if (rows.length < 50) break;
	}
	expect(seen).toHaveLength(120);
	expect(new Set(seen).size).toBe(120);
	expect(seen.slice(0, 3)).toEqual(["80", "40", "0"]);
});

test("there are limits for a guest, and for a day", async () => {
	const { db, add } = database();
	const guest = await add("guest", true);
	for (let index = 0; index < 100; index++) await save(db, guest, change(uuid(), "x"));
	expect(save(db, guest, change(uuid(), "x"))).rejects.toThrow("room for 100");
	const [first] = await list(db, guest, { place: "notes" });
	// A full account can still change what it has.
	await save(db, guest, change(first?.id ?? "", "y", { base: 1 }));

	expect(await count(db, "guests", 2, 3)).toBe(true);
	expect(await count(db, "guests", 2, 3)).toBe(false);
	expect(await count(db, "guests", 1, 3)).toBe(true);
	expect(await count(db, "guests", 1, 3)).toBe(false);
	expect(await count(db, "accounts", 1, 3)).toBe(true);

	const files = bucket();
	const stores = { bucket: files, images };
	const large = new File([new Uint8Array(11 * 1024 * 1024)], "a.jpg", { type: "image/jpeg" });
	expect(keep(db, stores, guest, large)).rejects.toThrow("larger than 10 MB");
	const page = new File(["<script>"], "a.html", { type: "text/html" });
	expect(keep(db, stores, guest, page)).rejects.toThrow("does not work");
	expect(files.files.size).toBe(0);
});

test("the cleaning takes old guests, the bin and unused pictures, and leaves the rest", async () => {
	const { db, add } = database();
	const now = Date.now();
	const files = bucket();
	const stores = { bucket: files, images };
	const old = new Date(now - 40 * DAY);
	const [ana, gone, here] = [
		await add("ana", false, old),
		await add("gone", true, old),
		await add("here", true, old),
	];
	const login = (userId: string, days: number) => ({
		id: uuid(),
		token: uuid(),
		userId,
		expiresAt: new Date(now + days * DAY),
	});
	await db.insert(session).values([login("gone", -1), login("here", 5)]);
	const lost = await keep(db, stores, gone, photo());
	const [used, unused] = [
		await keep(db, stores, ana, photo()),
		await keep(db, stores, ana, photo()),
	];
	await save(db, ana, change(uuid(), `![800x600](/pictures/${used.id})`));
	await save(db, here, change(uuid(), "still here"));
	const [fresh, binned] = [uuid(), uuid()];
	await save(db, ana, change(fresh, "a", { place: "bin" }));
	await save(db, ana, change(binned, "b", { place: "bin" }));
	await db
		.update(note)
		.set({ binned: now - 31 * DAY })
		.where(eq(note.id, binned));

	expect(await clean(db, files, now)).toEqual({ guests: 1, notes: 1, pictures: 0 });
	expect(await clean(db, files, now + 2 * DAY)).toEqual({ guests: 0, notes: 0, pictures: 1 });
	expect((await db.select().from(user)).map(({ id }) => id).sort()).toEqual(["ana", "here"]);
	expect([...files.files.keys()].sort()).toEqual([used.id, `${used.id}-small`].sort());
	expect([lost.id, unused.id].some((id) => files.files.has(id))).toBe(false);
	expect(await read(db, ana, fresh)).not.toBeNull();
	expect(await read(db, ana, binned)).toBeNull();

	// Someone who deletes the account takes everything along, also the words for the search.
	await removeAll(db, files, ana);
	await db.delete(user).where(eq(user.id, "ana"));
	expect(files.files.size).toBe(0);
	expect((await db.select().from(note)).map((row) => row.userId)).toEqual(["here"]);
	const words = await db.all("SELECT rowid FROM note_search WHERE note_search MATCH 'ana'");
	expect(words).toEqual([]);
});

test("an account gets what the guest had, also when both have a label with one name", async () => {
	const { db, add } = database();
	const [guest, ana, bob] = [await add("guest", true), await add("ana"), await add("bob")];
	const files = bucket();
	const labels = [
		{ id: uuid(), userId: guest.id, name: "Home", color: 1 },
		{ id: uuid(), userId: guest.id, name: "Trips", color: 2 },
		{ id: uuid(), userId: ana.id, name: "Home", color: 3 },
		{ id: uuid(), userId: bob.id, name: "Home", color: 4 },
	];
	await db.insert(label).values(labels);
	const [guestHome = "", trips = "", home = "", bobs = ""] = labels.map((it) => it.id);
	const picture = await keep(db, { bucket: files, images }, guest, photo());
	const [mine, his] = [uuid(), uuid()];
	const body = `rain\n![800x600](/pictures/${picture.id})`;
	await save(db, guest, change(mine, body, { labels: [guestHome, trips] }));
	await save(db, bob, change(his, "bob", { labels: [bobs] }));

	await handOver(db, guest.id, ana.id);
	await db.delete(user).where(eq(user.id, guest.id));
	const got = await read(db, ana, mine);
	expect(got?.body).toBe(body);
	expect(got?.labels.sort()).toEqual([home, trips].sort());
	expect(await search(db, ana, "rain")).toHaveLength(1);
	expect(await open(db, { bucket: files }, ana, picture.id, true)).not.toBeNull();
	expect((await read(db, bob, his))?.labels).toEqual([bobs]);
	expect(await db.select().from(label)).toHaveLength(3);
});

test("a guest starts with notes that are like any other", async () => {
	const { db, add } = database();
	const guest = await add("guest", true);
	await addStarters(db, guest.id);
	const rows = await list(db, guest, { place: "notes" });
	expect(rows.map((row) => row.title)).toEqual([
		"A good place to start",
		"Saturday market",
		"Night train to Lisbon",
		"Words that sound like what they are: murmur, crisp, puddle, hush.",
	]);
	expect(rows.map((row) => row.labels.length)).toEqual([0, 1, 1, 0]);
	expect(await search(db, guest, "olives")).toHaveLength(1);
	const id = rows[1]?.id ?? "";
	expect(await save(db, guest, change(id, "sold out", { base: 1 }))).toMatchObject({ version: 2 });
});
