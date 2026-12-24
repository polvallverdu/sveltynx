import { expect, test } from "bun:test";
import { database } from "../../test/d1.ts";
import type { Saved } from "./note.ts";
import type { Change } from "./note-schema.ts";
import { blank, type Content, Outbox } from "./outbox.ts";
import { list, read } from "./server/notes.ts";
import { type Owner, save } from "./server/save.ts";

/** What a phone keeps, which outlives the app. */
function memory(room = Number.POSITIVE_INFINITY) {
	const items = new Map<string, string>();
	return {
		items,
		get length() {
			return items.size;
		},
		key: (index: number) => [...items.keys()][index] ?? null,
		getItem: (key: string) => items.get(key) ?? null,
		setItem(key: string, value: string) {
			let used = key.length + value.length;
			for (const [other, text] of items) if (other !== key) used += other.length + text.length;
			if (used > room) throw new Error("QuotaExceededError");
			items.set(key, value);
		},
		removeItem: (key: string) => void items.delete(key),
	};
}
type Storage = ReturnType<typeof memory>;

/** Nothing goes by itself: the tests call `flush`. */
const later = () => () => {};
const open = (storage: Storage, send: (change: Change) => Promise<Saved>, user = "ana") =>
	new Outbox({ user, storage, send, later });
const offline = async (): Promise<Saved> => {
	throw new Error("No connection");
};
/** As the editor does, with the note that it shows. */
const write = (box: Outbox, id: string, content: Partial<Content>) =>
	box.change(box.get(id) ?? blank(id), content);
const uuid = () => crypto.randomUUID();

async function server() {
	const { db, add } = database();
	const ana: Owner = await add("ana");
	const send = (change: Change) => save(db, ana, structuredClone(change));
	const texts = async () => {
		const rows = await list(db, ana, { place: "notes" });
		return (await Promise.all(rows.map(({ id }) => read(db, ana, id)))).map((note) => note?.body);
	};
	return { db, ana, send, texts };
}

test("what was written without a connection is there after the app ended, and goes out later", async () => {
	const { send, texts } = await server();
	const phone = memory();
	const id = uuid();
	const before = open(phone, offline);
	write(before, id, { title: "Ideas", body: "one" });
	await before.flush();
	write(before, id, { body: "one two" });
	expect(before.state(id)).toBe("waiting");

	const after = open(phone, send);
	expect(after.get(id)).toMatchObject({ title: "Ideas", body: "one two" });
	expect(after.arrange(undefined, "notes").map((row) => row.title)).toEqual(["Ideas"]);
	await after.flush();
	expect(after.state(id)).toBe("saved");
	expect(await texts()).toEqual(["one two"]);
	// The note stays readable without a connection.
	expect(open(phone, offline).get(id)?.body).toBe("one two");
	// Another person on this phone sees nothing of it.
	expect(open(phone, offline, "bob").get(id)).toBeUndefined();
});

test("an answer that gets lost makes no second note", async () => {
	const { send, texts } = await server();
	let lost = 2;
	const outbox = open(memory(), async (change) => {
		const saved = await send(change);
		if (lost-- > 0) throw new Error("The answer got lost");
		return saved;
	});
	const id = uuid();
	write(outbox, id, { body: "a" });
	await outbox.flush();
	write(outbox, id, { body: "ab" });
	await outbox.flush();
	write(outbox, id, { body: "abc" });
	await outbox.flush();
	expect(outbox.state(id)).toBe("saved");
	expect(await texts()).toEqual(["abc"]);
});

test("writing goes on while a text is on its way", async () => {
	const { send, texts } = await server();
	const outbox = open(memory(), async (change) => {
		if (change.text?.body === "a") write(outbox, id, { body: "ab", pinned: true });
		return send(change);
	});
	const id = uuid();
	write(outbox, id, { body: "a" });
	await outbox.flush();
	expect(outbox.state(id)).toBe("saving");
	await outbox.flush();
	expect(outbox.state(id)).toBe("saved");
	expect(outbox.get(id)).toMatchObject({ body: "ab", pinned: true, version: 2 });
	expect(await texts()).toEqual(["ab"]);
});

test("the text of the other device stays, and this one goes on in its own note", async () => {
	const { db, ana, send, texts } = await server();
	const id = uuid();
	const [phone, tablet] = [open(memory(), send), open(memory(), send)];
	write(phone, id, { title: "Trip", body: "start" });
	await phone.flush();
	const seen = await read(db, ana, id);
	if (seen) tablet.see(seen);
	write(phone, id, { body: "phone" });
	await phone.flush();
	const editor = tablet.open(id);
	write(tablet, editor.id, { body: "tablet" });
	await tablet.flush();

	const twin = editor.id;
	expect(twin).not.toBe(id);
	expect(tablet.get(twin)).toMatchObject({ title: "Trip", body: "tablet", twinOf: id });
	write(tablet, twin, { body: "tablet, more" });
	await tablet.flush();
	expect((await texts()).sort()).toEqual(["phone", "tablet, more"]);
	// Who opens the note again gets the text of the other device.
	expect(tablet.open(id).id).toBe(id);
	expect(tablet.get(id)).toBeUndefined();
});

test("a label makes a new note too, and the next one stays with it", async () => {
	const { db, ana, send } = await server();
	const outbox = open(memory(), send);
	const id = uuid();
	write(outbox, id, { pinned: true });
	expect(outbox.get(id)?.pinned).toBe(true);
	await outbox.flush();
	expect(await read(db, ana, id)).toMatchObject({ body: "", pinned: true, version: 1 });
});

test("two tabs with drafts of one note lose neither", async () => {
	const { db, ana, send, texts } = await server();
	const browser = memory();
	const id = uuid();
	const first = open(browser, send);
	write(first, id, { body: "start" });
	await first.flush();
	const note = await read(db, ana, id);
	const tabs = [open(browser, offline), open(browser, offline)];
	tabs.forEach((tab, index) => {
		if (note) tab.see(note);
		write(tab, id, { body: `start, tab ${index}` });
	});
	// Both close before anything went out.
	const next = open(browser, send);
	await next.flush();
	await Bun.sleep(5);
	expect((await texts()).sort()).toEqual(["start, tab 0", "start, tab 1"]);
	expect([...browser.items.values()].filter((text) => text.includes('"draft"'))).toEqual([]);
});

test("an old answer does not take back what was just written", async () => {
	const { db, ana, send } = await server();
	const outbox = open(memory(), send);
	const id = uuid();
	write(outbox, id, { body: "a" });
	await outbox.flush();
	const old = await read(db, ana, id);
	write(outbox, id, { body: "ab" });
	if (old) outbox.see(old);
	expect(outbox.get(id)?.body).toBe("ab");
	await outbox.flush();
	if (old) outbox.see(old);
	expect(outbox.get(id)?.body).toBe("ab");
	// A list from before the note does not hide it, and one from after shows a deletion elsewhere.
	expect(outbox.arrange([], "notes")).toHaveLength(1);
	outbox.listed(Date.now() + 1);
	expect(outbox.arrange([], "notes")).toHaveLength(0);
});

test("a full browser keeps the drafts, and lets go of what was only read", async () => {
	const browser = memory(6_000);
	const outbox = open(browser, offline);
	for (let index = 0; index < 5; index++) {
		outbox.see({
			id: uuid(),
			title: "",
			body: "x".repeat(900),
			pinned: false,
			place: "notes",
			labels: [],
			version: 1,
			twinOf: null,
			changed: 1,
		});
	}
	const id = uuid();
	write(outbox, id, { body: "y".repeat(4_000) });
	expect(open(browser, offline).get(id)?.body).toHaveLength(4_000);
});

/** Numbers that look random and are the same each time. */
function dice(seed: number) {
	let state = seed;
	return (sides: number) => {
		state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
		return Math.floor((state / 2_147_483_648) * sides);
	};
}

// Two devices write in the same three notes, while requests and answers get lost and the apps end in
// the middle, or go on as a second tab. Each word is written once, and none is ever deleted, so all have to be somewhere.
test("no word is lost, whatever happens", async () => {
	for (let seed = 1; seed <= 1_000; seed++) {
		const roll = dice(seed);
		const { db, ana, send, texts } = await server();
		const notes = [uuid(), uuid(), uuid()];
		const storages = [memory(), memory()];
		let isBad = true;
		const network = async (change: Change) => {
			if (isBad && roll(3) === 0) throw new Error("The request got lost");
			const saved = await send(change);
			if (isBad && roll(3) === 0) throw new Error("The answer got lost");
			return saved;
		};
		const devices = storages.map((storage) => open(storage, network));
		// Each app has its three editors open all the time.
		const edit = (device: Outbox) => notes.map((id) => device.open(id));
		const editors = devices.map(edit);
		const words: string[] = [];
		for (let step = 0; step < 40; step++) {
			const which = roll(2);
			const device = devices[which] as Outbox;
			const id = editors[which]?.[roll(3)]?.id as string;
			const action = roll(10);
			if (action < 5) {
				const word = `w${step}`;
				words.push(word);
				write(device, id, { body: `${device.get(id)?.body ?? ""} ${word}` });
			} else if (action < 7) await device.flush();
			else if (action === 7) {
				const note = await read(db, ana, id);
				if (note) device.see(note);
			} else if (action === 8) {
				// The app ends while something may be on its way.
				void device.flush();
				devices[which] = open(storages[which] as Storage, network);
				editors[which] = edit(devices[which] as Outbox);
			} else if (device.get(id)) write(device, id, { pinned: roll(2) === 0 });
		}
		isBad = false;
		for (let round = 0; round < 3; round++) {
			for (const [index, storage] of storages.entries()) {
				devices[index] = open(storage, network);
				await devices[index]?.flush();
				await Bun.sleep(0);
			}
		}
		const all = (await texts()).join(" ").split(" ");
		expect({ seed, lost: words.filter((word) => !all.includes(word)) }).toEqual({ seed, lost: [] });
		for (const device of devices) expect(device.waiting).toBe(0);
	}
}, 60_000);
