import { expect, test } from "bun:test";
import * as SQLite from "@sveltynx/sqlite";
import { receive, send } from "../src/channel.js";

// The version for browsers, in a worker of Bun. The phone's side has the checks of `examples/native`.
Object.assign(globalThis, { crossOriginIsolated: true });

const CREATE = "CREATE TABLE entry (key TEXT PRIMARY KEY, value TEXT NOT NULL, picture BLOB)";

async function open(options?: SQLite.SQLiteOpenOptions) {
	const db = await SQLite.openDatabaseAsync(":memory:", { useNewConnection: true, ...options });
	db.execSync(CREATE);
	return db;
}

test("does what the store of Rocicorp Zero calls", async () => {
	const db = await open();
	const set = db.prepareSync("INSERT OR REPLACE INTO entry (key, value) VALUES (?, ?)");
	const get = db.prepareSync("SELECT value FROM entry WHERE key = ?");
	db.execSync("BEGIN IMMEDIATE");
	await set.executeForRawResultAsync(["a", "1"]);
	await (await set.executeForRawResultAsync("b", '"é🔑"')).getAllAsync();
	db.execSync("COMMIT");
	const read = async (...key: string[]) => (await get.executeForRawResultAsync(key)).getAllAsync();
	expect(await read("a")).toEqual([["1"]]);
	expect(await read("b")).toEqual([['"é🔑"']]);
	expect(await read("c")).toEqual([]);
	set.finalizeSync();
	get.finalizeSync();
	db.closeSync();
	expect(() => SQLite.deleteDatabaseSync(":memory:")).not.toThrow();
});

test("gives the same values in objects and lists", async () => {
	const db = await open();
	const values = ['a "b"\n\u0000', new Uint8Array([0, 255]), 0.1, -7, null, 2 ** 53 - 1];
	const names = values.map((_, at) => `? AS v${at}`).join();
	const statement = db.prepareSync(`SELECT ${names}`);
	expect(statement.executeForRawResultSync(values).getAllSync()).toEqual([values]);
	expect(db.getFirstSync(`SELECT ${names}`, values)).toEqual(
		Object.fromEntries(values.map((value, at) => [`v${at}`, value])),
	);
	db.closeSync();
});

test("does a change once, and fails with what SQLite says", async () => {
	const db = await open();
	const add = "INSERT INTO entry (key, value) VALUES (hex(randomblob(8)), 1)";
	db.getFirstSync(add);
	for await (const _ of db.getEachAsync(add));
	expect((await db.runAsync(`${add}, ('x', 1) RETURNING key`)).changes).toBe(2);
	expect(db.getFirstSync("SELECT count(*) AS n FROM entry")).toEqual({ n: 4 });
	const again = db.runAsync("INSERT INTO entry (key, value) VALUES ('x', 1)");
	// Not `rejects`, which stops Bun's thread, and the answer comes to it.
	const { message } = await again.then(
		() => new Error("it did not fail"),
		(error) => error,
	);
	expect(message).toBe("Error code 19: UNIQUE constraint failed: entry.key");
	expect(() => db.getAllSync("SELECT * FROM nope")).toThrow("no such table: nope");
	db.closeSync();
	expect(() => db.getAllSync("SELECT 1")).toThrow("closed");
});

test("frees the statement of a loop that ends early, and of one that fails", async () => {
	const db = await open({ finalizeUnusedStatementsBeforeClosing: false });
	for await (const row of db.getEachAsync("SELECT 1 AS a UNION SELECT 2")) {
		expect(row).toEqual({ a: 1 });
		break;
	}
	const read = async () => {
		for await (const _ of db.getEachAsync("SELECT abs(-9223372036854775807 - 1)"));
	};
	expect(String(await read().catch((error) => error))).toContain("integer overflow");
	// It would fail with a statement left.
	db.closeSync();
});

test("waits for an answer that is larger than the memory", async () => {
	const db = await open();
	const text = "é".repeat(1_500_000);
	db.runSync("INSERT INTO entry (key, value) VALUES ('a', ?)", text);
	expect(db.getFirstSync<{ value: string }>("SELECT value FROM entry")?.value === text).toBe(true);
	expect(db.serializeSync().length).toBe((await db.serializeAsync()).length);
	db.closeSync();
});

test("gives up on a worker that does not answer", () => {
	const buffer = new SharedArrayBuffer(1024);
	expect(() => receive(buffer, 0.05)).toThrow("did not answer");
	// It comes too late, and the worker must not wait for anybody.
	send(buffer, { value: 1 });
});

test("a browser leaves the key out, and an empty one is an error everywhere", async () => {
	const encryptionKey = "secret";
	const db = await open({ encryptionKey });
	expect(db.options).toEqual({ useNewConnection: true });
	expect(JSON.stringify(db)).not.toContain(encryptionKey);
	db.closeSync();
	expect(await SQLite.encryptDatabaseAsync("a.db", { encryptionKey })).toBe(false);
	expect(SQLite.encryptDatabaseSync("a.db", { encryptionKey })).toBe(false);
	for (const wrong of ["", null, 1] as never[]) {
		expect(() => SQLite.openDatabaseSync(":memory:", { encryptionKey: wrong })).toThrow(
			"not empty",
		);
		expect(() => SQLite.encryptDatabaseSync("a.db", { encryptionKey: wrong })).toThrow("not empty");
	}
	expect(() => SQLite.encryptDatabaseSync("a.db", {} as never)).toThrow("not empty");
});
