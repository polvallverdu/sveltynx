// One website in several tabs with the same database. `SQLITE_BROWSER=firefox` or `webkit` runs it in
// those, if Playwright has them. What only Chrome can be told to do is skipped there.
import assert from "node:assert/strict";
import { after, afterEach, before, beforeEach, test } from "node:test";
import { openPlainChrome } from "./sqlite/freeze.js";
import { browserName, openBrowser, serveSite } from "./sqlite/site.js";

const isChrome = browserName === "chrome";
const onlyChrome = { skip: !isChrome && "only Chrome can be told to do it" };

let site;
let browser;
let errors;

before(async () => {
	site = await serveSite();
});
after(() => site?.close());
beforeEach(async () => {
	browser = await openBrowser();
	errors = [];
});
afterEach(async () => {
	await browser.close();
	assert.deepEqual(errors, []);
});

async function openTab(path = "") {
	const tab = await browser.context.newPage();
	tab.on("pageerror", (error) => errors.push(error.message));
	await tab.goto(site.url + path);
	await tab.waitForFunction(() => window.isLoaded);
	return tab;
}

/** Makes a database that has `account`, of which the sum never changes, and `entry`. */
async function setUpBank(options) {
	window.db = await SQLite.openDatabaseAsync("bank.db", options);
	await db.withTransactionAsync(async () => {
		await db.execAsync(`
			CREATE TABLE IF NOT EXISTS account (id INTEGER PRIMARY KEY, money INTEGER NOT NULL);
			CREATE TABLE IF NOT EXISTS entry (id TEXT NOT NULL, data BLOB);
			INSERT OR IGNORE INTO account VALUES (1, 500), (2, 500);
		`);
	});
	window.move = (id, amount) =>
		db.withTransactionAsync(async () => {
			const { money } = await db.getFirstAsync("SELECT money FROM account WHERE id = 1");
			await db.runAsync("UPDATE account SET money = ? WHERE id = 1", money - amount);
			await db.runAsync("INSERT INTO entry (id) VALUES (?)", id);
			await db.runAsync("UPDATE account SET money = money + ? WHERE id = 2", amount);
		});
	window.count = async () => (await db.getFirstAsync("SELECT count(*) AS n FROM entry")).n;
}

async function openBank(options) {
	const tab = await openTab();
	await tab.evaluate(setUpBank, options);
	return tab;
}

const count = (tab) => tab.evaluate(() => count());

/** Fails unless the database is sound, the sum is right, and each of `ids` is there once. */
async function checkBank(tab, ids) {
	const found = await tab.evaluate(async () => ({
		sound: await db.getFirstAsync("PRAGMA integrity_check"),
		sum: await db.getFirstAsync("SELECT sum(money) AS sum FROM account"),
		twice: await db.getAllAsync("SELECT id FROM entry GROUP BY id HAVING count(*) > 1"),
		ids: (await db.getAllAsync("SELECT id FROM entry")).map(({ id }) => id),
	}));
	assert.deepEqual(found.sound, { integrity_check: "ok" });
	assert.deepEqual(found.sum, { sum: 1000 });
	assert.deepEqual(found.twice, []);
	const all = new Set(found.ids);
	assert.deepEqual(
		ids.filter((id) => !all.has(id)),
		[],
	);
	return found.ids;
}

test("three tabs read and write one database", async () => {
	const tabs = [await openBank(), await openBank(), await openBank()];
	const ids = await Promise.all(
		tabs.map((tab, at) =>
			tab.evaluate(async (at) => {
				const ids = [];
				for (let n = 0; n < 60; n++) {
					const id = `${at}-${n}`;
					await db.runAsync("INSERT INTO entry (id) VALUES (?)", id);
					// It sees its own at once.
					const own = await db.getFirstAsync("SELECT id FROM entry WHERE id = ?", id);
					if (own?.id !== id) throw new Error(`${id} is not there`);
					ids.push(id);
				}
				return ids;
			}, at),
		),
	);
	for (const tab of tabs) {
		assert.equal((await checkBank(tab, ids.flat())).length, 180);
	}
	// And one after the other, with nothing between.
	for (let n = 0; n < 6; n++) {
		await tabs[n % 3].evaluate(() => db.runAsync("INSERT INTO entry (id) VALUES (random())"));
		assert.equal(await count(tabs[(n + 1) % 3]), 181 + n);
	}
});

test("transactions of several tabs do not mix", async () => {
	const tabs = [await openBank(), await openBank(), await openBank()];
	const ids = await Promise.all(
		tabs.map((tab, at) =>
			tab.evaluate(async (at) => {
				const ids = [];
				for (let n = 0; n < 40; n++) {
					const id = `${at}-${n}`;
					// Each third one is undone.
					const isBad = n % 3 === 2;
					await db
						.withTransactionAsync(async () => {
							const { money } = await db.getFirstAsync("SELECT money FROM account WHERE id = 1");
							await db.runAsync("UPDATE account SET money = ? WHERE id = 1", money - 1);
							await new Promise((resolve) => setTimeout(resolve, Math.random() * 4));
							await db.runAsync("INSERT INTO entry (id) VALUES (?)", id);
							if (isBad) throw new Error("undo");
							await db.runAsync("UPDATE account SET money = money + 1 WHERE id = 2");
							ids.push(id);
						})
						.catch((error) => {
							if (!isBad) throw error;
						});
				}
				return ids;
			}, at),
		),
	);
	const all = ids.flat();
	assert.equal(all.length, 81);
	assert.equal((await checkBank(tabs[0], all)).length, 81);
	const money = await tabs[1].evaluate(() => db.getAllAsync("SELECT money FROM account"));
	assert.deepEqual(money, [{ money: 500 - 81 }, { money: 500 + 81 }]);
});

test("a transaction keeps the other tabs waiting, and they see nothing of it", async () => {
	const [first, second] = [await openBank(), await openBank()];
	await first.evaluate(async () => {
		await db.execAsync("BEGIN");
		await db.runAsync("INSERT INTO entry (id) VALUES ('a')");
	});
	const seen = second.evaluate(() => count());
	const isEarly = await Promise.race([
		seen.then(() => true),
		new Promise((resolve) => setTimeout(resolve, 500, false)),
	]);
	assert.equal(isEarly, false);
	await first.evaluate(() => db.execAsync("ROLLBACK"));
	assert.equal(await seen, 0);
});

/** Ways in which a tab can end while it has the database. */
const ends = {
	closes: (tab) => tab.close(),
	reloads: (tab) => tab.reload(),
	...(isChrome && {
		async crashes(tab) {
			const session = await browser.context.newCDPSession(tab);
			const crashed = tab.waitForEvent("crash");
			session.send("Page.crash").catch(() => {});
			await crashed;
		},
	}),
};

for (const [how, end] of Object.entries(ends)) {
	test(`nothing is lost or done twice when a tab ${how} in the middle of its work`, async () => {
		const stays = await openBank();
		const done = [];
		let undone = 0;
		for (let round = 0; round < 8; round++) {
			const ending = await openBank();
			await ending.exposeFunction("tellDone", (id) => {
				done.push(id);
			});
			await ending.evaluate(async (round) => {
				// It writes to the file before the end of a transaction, so what is left has to be undone.
				await db.execAsync("PRAGMA cache_size = 5");
				window.work = (async () => {
					for (let n = 0; ; n++) {
						const id = `${round}-${n}`;
						await db.withTransactionAsync(async () => {
							await db.runAsync("UPDATE account SET money = money - 1 WHERE id = 1");
							await db.runAsync("INSERT INTO entry (id, data) VALUES (?, zeroblob(300000))", id);
							await db.runAsync("UPDATE entry SET data = randomblob(200000) WHERE id = ?", id);
							await db.runAsync("UPDATE account SET money = money + 1 WHERE id = 2");
						});
						await tellDone(id);
					}
				})();
				window.work.catch(() => {});
			}, round);
			while (!done.some((id) => id.startsWith(`${round}-`))) {
				await new Promise((resolve) => setTimeout(resolve, 5));
			}
			// The other tab works meanwhile, and has queries that wait when this one ends.
			const others = stays.evaluate(async (round) => {
				const ids = Array.from({ length: 10 }, (_, n) => `stays-${round}-${n}`);
				for (const id of ids) await move(id, 1);
				return ids;
			}, round);
			await new Promise((resolve) => setTimeout(resolve, 10 + round * 13));
			await end(ending);
			done.push(...(await others));
			const all = await checkBank(stays, done);
			// One that was committed as the tab ended, which could not tell.
			assert.ok(all.length - done.length <= round + 1, `${all.length - done.length} too many`);
			undone = all.length - done.length;
			if (!ending.isClosed()) await ending.close().catch(() => {});
		}
		assert.ok(done.length > 80 && undone <= 8);
	});
}

test("the others go on when the tab with a transaction ends", async () => {
	for (const end of Object.values(ends)) {
		const [first, second] = [await openBank(), await openBank()];
		const before = await count(second);
		await first.evaluate(async () => {
			await db.execAsync("PRAGMA cache_size = 5; BEGIN IMMEDIATE");
			await db.runAsync("INSERT INTO entry VALUES ('never', randomblob(500000))");
			await db.runAsync("UPDATE account SET money = 0");
		});
		const waits = second.evaluate(() => move(String(Math.random()), 5));
		await new Promise((resolve) => setTimeout(resolve, 200));
		await end(first);
		await waits;
		assert.equal(await count(second), before + 1);
		await checkBank(second, []);
		await first.close().catch(() => {});
		await second.close();
	}
});

test("a tab ends in the middle of one long query", async () => {
	const [first, second] = [await openBank(), await openBank()];
	await first.evaluate(async () => {
		db.runAsync(`WITH RECURSIVE n (i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 30000000)
			INSERT INTO entry (id) SELECT 'long' || i FROM n`).catch(() => {});
	});
	await new Promise((resolve) => setTimeout(resolve, 700));
	const waits = second.evaluate(() => move("short", 5));
	await new Promise((resolve) => setTimeout(resolve, 300));
	await first.close();
	await waits;
	assert.deepEqual(await checkBank(second, ["short"]), ["short"]);
});

test("a hidden tab lets the others go on", async () => {
	const [first, second] = [await openBank(), await openBank()];
	const isHeld = () =>
		second.evaluate(async () =>
			(await navigator.locks.query()).held.some(({ name }) => name === "sveltynx-sqlite"),
		);
	assert.equal(await count(first), 0);
	assert.equal(await isHeld(), true);
	const hide = (state) =>
		first.evaluate((state) => {
			Object.defineProperty(document, "visibilityState", { value: state, configurable: true });
			document.dispatchEvent(new Event("visibilitychange"));
		}, state);
	await hide("hidden");
	// It lets go before anybody asks, as it may not hear who does.
	await new Promise((resolve) => setTimeout(resolve, 900));
	assert.equal(await isHeld(), false);
	assert.equal(await count(first), 0);

	// A transaction that does nothing for some seconds is undone, and fails when it goes on.
	const failed = await first.evaluate(async () => {
		window.go = undefined;
		const waits = new Promise((resolve) => {
			window.go = resolve;
		});
		window.transaction = db
			.withTransactionAsync(async () => {
				await db.runAsync("INSERT INTO entry (id) VALUES ('hidden 1')");
				await waits;
				await db.runAsync("INSERT INTO entry (id) VALUES ('hidden 2')");
			})
			.then(
				() => "it did not fail",
				(error) => error.message,
			);
		await new Promise((resolve) => setTimeout(resolve, 100));
		return "started";
	});
	assert.equal(failed, "started");
	const start = Date.now();
	assert.equal(await count(second), 0);
	assert.ok(Date.now() - start > 3_000 && Date.now() - start < 8_000);
	await hide("visible");
	const message = await first.evaluate(() => {
		window.go();
		return window.transaction;
	});
	assert.match(message, /The transaction was undone, because the page was in the background/);
	// The connection is as good as before.
	await first.evaluate(() => move("after", 1));
	assert.deepEqual(await checkBank(second, ["after"]), ["after"]);
});

test("a tab that the browser freezes does not stop the others", onlyChrome, async () => {
	const chrome = await openPlainChrome();
	try {
		const frozen = await chrome.openTab(site.url);
		const other = await chrome.openTab(site.url);
		await frozen.evaluate(setUpBank);
		await other.evaluate(setUpBank);
		await frozen.evaluate(async () => {
			await db.execAsync("PRAGMA foreign_keys = ON");
			window.insert = await db.prepareAsync("INSERT INTO entry (id) VALUES (?)");
		});
		/** Runs `work` in one tab, freezes it, and gives what `next` says there when it is back. */
		const freeze = async (work, id, next) => {
			await frozen.show();
			await frozen.evaluate(work);
			await other.show();
			await frozen.setState("frozen");
			const start = Date.now();
			await other.evaluate((id) => move(id, 1), id);
			// Chrome gives a query that runs 2 seconds before it ends a worker.
			assert.ok(Date.now() - start < 4_000, `it took ${Date.now() - start} ms`);
			await frozen.setState("active");
			return frozen.evaluate(next);
		};
		// With the files, and nothing to do.
		assert.equal(
			await freeze(
				() => count(),
				"1",
				() => count(),
			),
			1,
		);
		// In a transaction. What comes after in it fails, and the next one works.
		const messages = await freeze(
			async () => {
				await db.execAsync("BEGIN IMMEDIATE");
				await db.runAsync("INSERT INTO entry (id) VALUES ('never')");
			},
			"2",
			async () => {
				const fail = (sql) =>
					db.runAsync(sql).then(
						() => "it did not fail",
						(error) => error.message,
					);
				const messages = [
					await fail("INSERT INTO entry (id) VALUES ('never')"),
					await fail("COMMIT"),
				];
				await move("3", 1);
				return messages;
			},
		);
		for (const message of messages) assert.match(message, /The transaction was undone/);
		// In a query, which says that nobody knows what it did.
		const message = await freeze(
			() => {
				window.long = db
					.runAsync(
						`WITH RECURSIVE n (i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 9000000)
						INSERT INTO entry (id) SELECT 'never' || max(i) FROM n`,
					)
					.catch((error) => error.message);
				return new Promise((resolve) => setTimeout(resolve, 100));
			},
			"4",
			() => window.long,
		);
		assert.match(message, /it is not known whether this query ran/);
		// The connection has its setting, and its statement.
		const after = await frozen.evaluate(async () => {
			await insert.executeAsync("5");
			return db.getFirstAsync("PRAGMA foreign_keys");
		});
		assert.deepEqual(after, { foreign_keys: 1 });
		const ids = await checkBank(other, ["1", "2", "3", "4", "5"]);
		// The long query may have ended before the freeze: its error says that nobody knows. Nothing else
		// may be there, such as what the undone transaction wrote.
		const long = "never9000000";
		assert.deepEqual(ids.filter((id) => id !== long).sort(), ["1", "2", "3", "4", "5"]);
		await other.evaluate((id) => db.runAsync("DELETE FROM entry WHERE id = ?", id), long);

		// The next page of the same tab, and back to the first, which the browser may have kept.
		await other.evaluate(() => db.execAsync("BEGIN IMMEDIATE; DELETE FROM entry"));
		await other.goTo(`${site.url}?next`);
		await other.evaluate(setUpBank);
		assert.equal(await other.evaluate(() => count()), 5);
		await other.goTo(null);
		await other.evaluate(async () => {
			await window.db?.execAsync("ROLLBACK").catch(() => {});
		});
		await other.evaluate(setUpBank);
		assert.equal(await other.evaluate(() => count()), 5);
		await frozen.evaluate(() => move("6", 1));
	} finally {
		await chrome.close();
	}
});

test("a page that never ends its work does not stop the others", async () => {
	const [first, second] = [await openBank(), await openBank()];
	await count(first);
	first
		.evaluate(() => {
			const end = Date.now() + 3000;
			while (Date.now() < end);
		})
		.catch(() => {});
	const start = Date.now();
	await second.evaluate(() => move("1", 1));
	// In Safari a worker cannot close a file while its page is at work.
	assert.ok(Date.now() - start < (browserName === "webkit" ? 5000 : 2000));
});

test("prepared statements and loops stay in their tab", async () => {
	const [first, second] = [await openBank(), await openBank()];
	await first.evaluate(async () => {
		for (let n = 0; n < 50; n++) {
			await db.runAsync("INSERT INTO entry VALUES (?, ?)", `${n}`, new Uint8Array([n, 255]));
		}
		window.add = await db.prepareAsync("INSERT INTO entry (id) VALUES (?)");
		window.read = await db.prepareAsync("SELECT id, data FROM entry WHERE data IS NOT NULL");
		window.rows = await read.executeAsync();
		window.found = [(await rows.next()).value];
	});
	// Its loop is not at the end, and the other tab writes. The loop has the rows of when it began.
	await second.evaluate(async () => {
		await db.runAsync("UPDATE entry SET data = zeroblob(1)");
		await db.execAsync("ALTER TABLE entry ADD COLUMN extra TEXT DEFAULT 'x'");
	});
	const found = await first.evaluate(async () => {
		await add.executeAsync("new");
		for await (const row of rows) found.push(row);
		return found.map(({ id, data }) => [id, ...data]);
	});
	assert.deepEqual(
		found,
		Array.from({ length: 50 }, (_, n) => [`${n}`, n, 255]),
	);
	// It is compiled again for the new column.
	const again = await first.evaluate(async () => {
		const all = await (await read.executeAsync()).getAllAsync();
		await read.finalizeAsync();
		await add.finalizeAsync();
		return [all.length, [...all[0].data]];
	});
	assert.deepEqual(again, [50, [0]]);
	assert.equal(await count(second), 51);
	// A loop over each row, with a break, and one that fails at its third row.
	const parts = await Promise.all(
		[first, second].map((tab) =>
			tab.evaluate(async () => {
				const parts = [];
				for await (const { id } of db.getEachAsync("SELECT id FROM entry ORDER BY rowid")) {
					await db.runAsync("INSERT INTO entry (id) VALUES ('in a loop')");
					if (parts.push(id) === 5) break;
				}
				try {
					const bad =
						"SELECT 1 AS a UNION ALL SELECT 2 UNION ALL SELECT abs(-9223372036854775807 - 1) FROM account";
					for await (const { a } of db.getEachAsync(bad)) {
						await new Promise((resolve) => setTimeout(resolve, 60));
						parts.push(a);
					}
				} catch (error) {
					parts.push(error.message);
				}
				return parts;
			}),
		),
	);
	for (const part of parts) {
		assert.deepEqual(part, ["0", "1", "2", "3", "4", 1, 2, "Error code 1: integer overflow"]);
	}
	assert.equal(await count(first), 61);
});

test("the change listener hears of other tabs, once they commit", async () => {
	const options = { enableChangeListener: true };
	const tabs = [await openBank(options), await openBank(options), await openBank()];
	for (const tab of tabs) {
		await tab.evaluate(() => {
			window.heard = [];
			SQLite.addDatabaseChangeListener(({ databaseFilePath, tableName, rowId, typeId }) =>
				heard.push([databaseFilePath, tableName, rowId, typeId].join(" ")),
			);
		});
	}
	await tabs[0].evaluate(async () => {
		await db.runAsync("INSERT INTO entry (id) VALUES ('a')");
		await db
			.withTransactionAsync(async () => {
				await db.runAsync("INSERT INTO entry (id) VALUES ('b')");
				throw new Error("undo");
			})
			.catch(() => {});
		await db.withTransactionAsync(async () => {
			await db.runAsync("UPDATE entry SET data = x'00'");
			await db.runAsync("DELETE FROM entry WHERE 1");
		});
		const memory = await SQLite.openDatabaseAsync(":memory:", { enableChangeListener: true });
		await memory.execAsync("CREATE TABLE t (x); INSERT INTO t VALUES (1)");
	});
	await tabs[1].waitForFunction(() => window.heard.length >= 3);
	await new Promise((resolve) => setTimeout(resolve, 200));
	const heard = (tab) => tab.evaluate(() => window.heard);
	const committed = [
		"/bank.db entry 1 insert",
		"/bank.db entry 1 update",
		"/bank.db entry 1 delete",
	];
	assert.deepEqual(await heard(tabs[1]), committed);
	// The tab itself hears each at once, as before. One that did not ask for them hears none.
	assert.equal((await heard(tabs[0])).length, 5);
	assert.deepEqual(await heard(tabs[2]), []);
});

test("the key-value store is one for all the tabs", async () => {
	const tabs = [await openTab(), await openTab()];
	const add = (tab) =>
		tab.evaluate(async () => {
			window.store = new SQLiteStorage("store");
			for (let n = 0; n < 40; n++) {
				await store.setItemAsync("count", (old) => String(Number(old ?? 0) + 1));
			}
		});
	await Promise.all(tabs.map(add));
	for (const tab of tabs) {
		assert.equal(await tab.evaluate(() => store.getItemAsync("count")), "80");
	}
	await tabs[0].evaluate(() =>
		store.multiSet([
			["a", "1"],
			["b", "2"],
		]),
	);
	assert.deepEqual(await tabs[1].evaluate(async () => (await store.getAllKeysAsync()).sort()), [
		"a",
		"b",
		"count",
	]);
});

test("a database that is open in another tab is not deleted", async () => {
	const [first, second] = [await openBank(), await openBank()];
	const remove = (tab, name = "bank.db") =>
		tab.evaluate(
			(name) =>
				SQLite.deleteDatabaseAsync(name).then(
					() => "deleted",
					(error) => error.message,
				),
			name,
		);
	assert.match(await remove(first), /currently open/);
	await first.evaluate(() => db.closeAsync());
	assert.match(await remove(first), /open in another tab/);
	await second.evaluate(() => db.closeAsync());
	assert.equal(await remove(first), "deleted");
	assert.match(await remove(second), /not found/);
	// Names that a web address would change.
	const names = ["with space.db", "what?.db", "a#b.db", "café/ñ.db"];
	for (const name of names) {
		const read = (tab) =>
			tab.evaluate(async (name) => {
				const db = await SQLite.openDatabaseAsync(name);
				await db.execAsync("CREATE TABLE IF NOT EXISTS t (x); INSERT INTO t VALUES (1)");
				const { n } = await db.getFirstAsync("SELECT count(*) AS n FROM t");
				await db.closeAsync();
				return n;
			}, name);
		assert.equal(await read(first), 1);
		assert.equal(await read(second), 2);
		assert.equal(await remove(second, name), "deleted");
	}
});

test("a database of the first versions opens, and goes back to them", async () => {
	const old = await openTab();
	const write = await old.evaluate(() =>
		older("CREATE TABLE t (x); INSERT INTO t VALUES (1), (2); SELECT * FROM t"),
	);
	assert.deepEqual(write.rows, [{ x: 1 }, { x: 2 }]);
	const tab = await openTab();
	const read = () =>
		tab.evaluate(async () => {
			try {
				window.db ??= await SQLite.openDatabaseAsync("older.db");
				await db.runAsync("INSERT INTO t VALUES (3)");
				return (await db.getAllAsync("SELECT x FROM t")).map(({ x }) => x);
			} catch (error) {
				return error.message;
			}
		});
	// That version never lets go while its tab is open.
	assert.match(await read(), /It may show an older version of this website/);
	await old.close();
	assert.deepEqual(await read(), [1, 2, 3]);
	await tab.close();
	const again = await (await openTab()).evaluate(() => older("SELECT count(*) AS n FROM t"));
	assert.deepEqual(again.rows, [{ n: 3 }]);
});

test("the functions that end in Sync work in each tab", async () => {
	const tabs = [await openTab("isolated/"), await openTab("isolated/")];
	for (const tab of tabs) {
		await tab.evaluate(async () => {
			window.db = await SQLite.openDatabaseAsync("sync.db");
			db.execSync("CREATE TABLE IF NOT EXISTS t (x)");
		});
	}
	await Promise.all(
		tabs.map((tab) =>
			tab.evaluate(async (isSafari) => {
				for (let n = 0; n < 40; n++) {
					// There the page would keep its own worker from having the next turn.
					if (isSafari) await db.getFirstAsync("SELECT 1");
					db.withTransactionSync(() => {
						const { n } = db.getFirstSync("SELECT count(*) AS n FROM t");
						db.runSync("INSERT INTO t VALUES (?)", n);
					});
				}
			}, browserName === "webkit"),
		),
	);
	for (const tab of tabs) {
		const rows = await tab.evaluate(async (isSafari) => {
			if (isSafari) await db.getFirstAsync("SELECT 1");
			return db.getAllSync("SELECT x FROM t ORDER BY x");
		}, browserName === "webkit");
		assert.deepEqual(
			rows.map(({ x }) => x),
			Array.from({ length: 80 }, (_, x) => x),
		);
	}
	if (browserName === "webkit") {
		// Without that it says so at once, and the next one works.
		await tabs[1].evaluate(() => db.getFirstAsync("SELECT count(*) FROM t"));
		const said = await tabs[0].evaluate(async () => {
			const said = [];
			for (let n = 0; n < 2; n++) {
				await new Promise((resolve) => setTimeout(resolve, 300));
				try {
					said.push(db.getFirstSync("SELECT count(*) AS n FROM t").n);
				} catch (error) {
					said.push(error.message);
				}
			}
			return said;
		});
		assert.match(said[0], /In Safari the functions that end in Sync cannot wait/);
		assert.equal(said[1], 80);
	}
	// A file that was there before has room for more.
	const later = await openTab("isolated/");
	const size = await later.evaluate(async () => {
		window.db = await SQLite.openDatabaseAsync("sync.db");
		db.runSync("INSERT INTO t VALUES (zeroblob(2000000))");
		return db.getFirstSync("SELECT max(length(x)) AS size FROM t").size;
	});
	assert.equal(size, 2_000_000);
	const tab = await openTab();
	const message = await tab.evaluate(async () => {
		window.db = await SQLite.openDatabaseAsync("sync.db");
		try {
			db.getAllSync("SELECT x FROM t");
		} catch (error) {
			return error.message;
		}
	});
	assert.match(message, /Cross-Origin-Opener-Policy/);
});

test("a tab says so when another has the database for too long", async () => {
	const [first, second] = [await openBank(), await openBank()];
	await first.evaluate(() => db.execAsync("BEGIN IMMEDIATE"));
	const message = await second.evaluate(() =>
		db.runAsync("INSERT INTO entry (id) VALUES ('late')").then(
			() => "it did not fail",
			(error) => error.message,
		),
	);
	assert.match(message, /Error code 5: database is locked. Another tab has been using SQLite/);
	// A page does not stand still for that long.
	const third = await openTab("isolated/");
	const sync = await third.evaluate(async () => {
		const memory = await SQLite.openDatabaseAsync(":memory:");
		await memory.closeAsync();
		const start = performance.now();
		try {
			SQLite.openDatabaseSync("bank.db");
			return ["it did not fail"];
		} catch (error) {
			return [error.message, performance.now() - start];
		}
	});
	assert.match(sync[0], browserName === "webkit" ? /cannot wait/ : /for 3 seconds/);
	assert.ok(sync[1] < 4_000);
	await first.evaluate(() => db.execAsync("COMMIT"));
	assert.equal(await count(second), 0);
});

test("a page that does not use SQLite loads nothing of it", async () => {
	site.requests.length = 0;
	const tab = await openTab();
	await new Promise((resolve) => setTimeout(resolve, 300));
	assert.deepEqual(
		site.requests.filter((path) => /worker|wasm|sqlite3/.test(path)),
		[],
	);
	await tab.evaluate(() => SQLite.openDatabaseAsync(":memory:"));
	assert.equal(site.requests.filter((path) => path.endsWith(".wasm")).length, 1);
});
