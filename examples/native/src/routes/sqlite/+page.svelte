<script lang="ts">
	import * as SQLite from '@sveltynx/sqlite';
	import { SQLiteStorage } from '@sveltynx/sqlite/kv-store';
	import { NativeError } from 'sveltynx/module';
	import Checks from '#lib/Checks.svelte';
	import { equal, fails } from '#lib/checks.ts';

	type Item = { id: number; name: string; price: number | null; picture: Uint8Array | null };
	const CREATE =
		'CREATE TABLE items (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, price REAL, picture BLOB)';

	/** A database in memory that no other check has. */
	function memory(options: SQLite.SQLiteOpenOptions = {}) {
		const db = SQLite.openDatabaseSync(':memory:', { useNewConnection: true, ...options });
		db.execSync(CREATE);
		return db;
	}
	/** Runs a check with a database in memory, and closes it. */
	const within =
		(body: (db: SQLite.SQLiteDatabase) => unknown, options?: SQLite.SQLiteOpenOptions) =>
		async () => {
			const db = memory(options);
			try {
				await body(db);
			} finally {
				await db.closeAsync();
			}
		};
	const codeOf = async (body: () => unknown) => {
		try {
			await body();
		} catch (error) {
			return error instanceof NativeError ? error.code : String(error);
		}
	};
	const remove = (name: string) => {
		try {
			SQLite.deleteDatabaseSync(name);
		} catch (error) {
			if (!/not found/.test(String(error))) throw error;
		}
	};
	const value = (db: SQLite.SQLiteDatabase, sql: string, ...params: SQLite.SQLiteBindValue[]) =>
		db.getFirstSync<{ v: unknown }>(`SELECT ${sql} AS v`, params)?.v;

	const isWeb = SQLite.defaultDatabaseDirectory === '/';

	const encryptionKey = `x'${'0123456789abcdef'.repeat(4)}'`;
	const password = `it's a "pässword"`;
	/** Runs a check with a name for a file, in an app that can encrypt. */
	const encrypted = (body: (name: string) => Promise<unknown>) => async () => {
		// MODULES_SQLCIPHER=true builds one that can.
		if (isWeb || (await codeOf(() => SQLite.openDatabaseSync('probe.db', { encryptionKey }).closeSync()))) return;
		remove('encrypted.db');
		await body('encrypted.db');
		remove('encrypted.db');
	};

	const all = {
		'has a folder for databases': async () => {
			// A browser loads SQLite first, and only then can a function wait for it.
			await (await SQLite.openDatabaseAsync(':memory:')).closeAsync();
			equal(isWeb || /\/SQLite$/.test(SQLite.defaultDatabaseDirectory ?? ''), true);
		},
		'has FTS5, JSON and math': within((db) => {
			console.info(`CHECK NOTE SQLite ${value(db, 'sqlite_version()')}`);
			db.execSync(`CREATE VIRTUAL TABLE notes USING fts5(body);
				INSERT INTO notes VALUES ('a quick fox'), ('a slow dog')`);
			equal(db.getAllSync('SELECT body FROM notes WHERE notes MATCH ?', 'fox'), [{ body: 'a quick fox' }]);
			equal(value(db, `'{"a":[1,2]}' ->> '$.a[1]'`), 2);
			equal(value(db, 'round(sqrt(2), 3)'), 1.414);
		}),
		'gives every value back': within(async (db) => {
			const values = [
				'café "quotes" \\ 🔑\n\t\u0001 ',
				'',
				0,
				42,
				-7,
				0.1,
				1e300,
				5e-324,
				123456789012.5,
				Number.MAX_SAFE_INTEGER,
				Number.MIN_SAFE_INTEGER,
				null,
				new Uint8Array([0, 1, 127, 128, 255]),
				new Uint8Array(0)
			];
			for (const one of values) {
				equal(value(db, '?', one), one);
				equal((await db.getFirstAsync<{ v: unknown }>('SELECT ? AS v', [one]))?.v, one);
			}
			// The engine's JSON.stringify and JSON.parse may not take a zero, so these compare the text itself.
			for (const one of ['a\u0000b', '\ufeffé\u0000🔑\u0000']) equal(value(db, '?', one) === one, true);
			equal([value(db, '?', true), value(db, '?', false)], [1, 0]);
			equal(value(db, '?', new Uint8Array([1, 2]).buffer), new Uint8Array([1, 2]));
			equal(value(db, '9e999') === Infinity, true);
			equal(value(db, '-9e999') === -Infinity, true);
			equal(value(db, '9007199254740993') === 9007199254740992, true);
			equal(value(db, '9223372036854775807') === 2 ** 63, true);
		}),
		'tells SQLite the types': within((db) => {
			const types = [1, 1.5, 'a', null, new Uint8Array(1), true].map((one) => value(db, 'typeof(?)', one));
			equal(types, ['integer', 'real', 'text', 'null', 'blob', 'integer']);
		}),
		'takes parameters in every form': within(async (db) => {
			const sql = 'SELECT ? AS a, ? AS b';
			const wanted = { a: 1, b: 'x' };
			equal(db.getFirstSync(sql, 1, 'x'), wanted);
			equal(db.getFirstSync(sql, [1, 'x']), wanted);
			equal(await db.getFirstAsync('SELECT $a AS a, :b AS b', { $a: 1, ':b': 'x', $no: 3 }), wanted);
			equal(db.getFirstSync(sql, [1]), { a: 1, b: null });
			equal(db.getFirstSync('SELECT ? AS a', [undefined as never]), { a: null });
			await fails(() => db.getFirstSync(sql, [{} as never, 1]), /parameter/);
		}),
		'runs, and tells what changed': within(async (db) => {
			const insert = 'INSERT INTO items (name, price) VALUES (?, ?)';
			equal(db.runSync(insert, 'a', 1), { lastInsertRowId: 1, changes: 1 });
			equal(await db.runAsync(insert, ['b', 2]), { lastInsertRowId: 2, changes: 1 });
			equal((await db.runAsync('UPDATE items SET price = 5')).changes, 2);
			equal(await db.getAllAsync('SELECT name, price FROM items'), [
				{ name: 'a', price: 5 },
				{ name: 'b', price: 5 }
			]);
			equal(await db.getFirstAsync('SELECT * FROM items WHERE id = 9'), null);
			equal(db.getAllSync('SELECT * FROM items WHERE id = 9'), []);
		}),
		'keeps blobs in their rows': within(async (db) => {
			for (let at = 1; at <= 5; at++) {
				const picture = at % 2 ? Uint8Array.from({ length: at }, () => at) : null;
				db.runSync('INSERT INTO items (name, picture) VALUES (?, ?)', `${at}`, picture);
			}
			const rows = await db.getAllAsync<Item>('SELECT id, picture FROM items ORDER BY id');
			equal(rows.map(({ picture }) => picture?.length ?? 0), [1, 0, 3, 0, 5]);
			equal(rows[2]?.picture, new Uint8Array([3, 3, 3]));
			const statement = db.prepareSync('SELECT picture, name, picture FROM items WHERE id = 3');
			const three = new Uint8Array([3, 3, 3]);
			equal(statement.executeForRawResultSync().getAllSync(), [[three, '3', three]]);
			equal(statement.executeSync().getAllSync(), [{ name: '3', picture: three }]);
			statement.finalizeSync();
			// The last of two columns with a name wins.
			equal(db.getFirstSync(`SELECT x'01' AS a, 'text' AS a`), { a: 'text' });
			equal(db.getFirstSync(`SELECT 'text' AS a, x'01' AS a`), { a: new Uint8Array([1]) });
		}),
		'says what is wrong': within(async (db) => {
			db.runSync('INSERT INTO items (name) VALUES (?)', 'a');
			const again = () => db.runSync('INSERT INTO items (name) VALUES (?)', 'a');
			await fails(again, /Error code 19: UNIQUE constraint failed: items.name/);
			equal(await codeOf(again), 'ERR_INTERNAL_SQLITE_ERROR');
			await fails(() => db.getAllAsync('SELECT * FROM nope'), /no such table: nope/);
			await fails(() => db.execAsync('CREATE nonsense'), /syntax error/);
			await fails(() => db.prepareSync('SELEC 1'), /syntax error/);
			await fails(() => db.runSync(''), /Error code 21/);
			equal(
				await codeOf(() => db.loadExtensionAsync('/nowhere')),
				isWeb ? 'ERR_UNSUPPORTED_OPERATION' : 'ERR_INTERNAL_SQLITE_ERROR'
			);
			equal(value(db, '(SELECT count(*) FROM items)'), 1);
		}),
		'runs a statement many times': within(async (db) => {
			const insert = await db.prepareAsync('INSERT INTO items (name, price) VALUES ($name, $price)');
			for (const name of ['a', 'b', 'c']) await insert.executeAsync({ $name: name, $price: 1 });
			await insert.finalizeAsync();
			equal(await codeOf(() => insert.executeAsync({})), 'ERR_ACCESS_CLOSED_RESOURCE');
			const statement = await db.prepareAsync('SELECT name FROM items WHERE name >= ? ORDER BY name');
			equal(await statement.getColumnNamesAsync(), ['name']);
			equal(statement.getColumnNamesSync(), ['name']);
			const result = await statement.executeAsync<Item>('a');
			equal(await result.getFirstAsync(), { name: 'a' });
			await fails(() => result.getAllAsync(), /resetAsync/);
			await result.resetAsync();
			equal(await result.getAllAsync(), [{ name: 'a' }, { name: 'b' }, { name: 'c' }]);
			await result.resetAsync();
			equal(await result.getFirstAsync(), { name: 'a' });
			const raw = await statement.executeForRawResultAsync('b');
			equal(await raw.getAllAsync(), [['b'], ['c']]);
			await fails(() => result.resetAsync(), /ran again/);
			const sync = statement.executeSync<Item>('b');
			equal([...sync], [{ name: 'b' }, { name: 'c' }]);
			sync.resetSync();
			equal(sync.getFirstSync(), { name: 'b' });
			statement.finalizeSync();
		}),
		'does a change once': within(async (db) => {
			const insert = `INSERT INTO items (name) VALUES (hex(randomblob(8)))`;
			const count = () => value(db, '(SELECT count(*) FROM items)');
			await db.getFirstAsync(insert);
			db.getFirstSync(insert);
			db.getAllSync(insert);
			for await (const _ of db.getEachAsync(insert));
			for (const _ of db.getEachSync(insert));
			equal(count(), 5);
			equal((await db.getFirstAsync<Item>(`${insert} RETURNING id`))?.id, 6);
			equal((await db.runAsync(`${insert}, ('x'), ('y') RETURNING id`)).changes, 3);
			equal(count(), 9);
		}),
		'goes through rows one at a time': within(async (db) => {
			const series = 'WITH RECURSIVE n(v) AS (SELECT 1 UNION ALL SELECT v + 1 FROM n WHERE v < ?) SELECT v FROM n';
			const seen: number[] = [];
			for await (const { v } of db.getEachAsync<{ v: number }>(series, 10)) {
				seen.push(v);
				if (v === 5) break;
			}
			equal(seen, [1, 2, 3, 4, 5]);
			equal([...db.getEachSync<{ v: number }>(series, 3)].map(({ v }) => v), [1, 2, 3]);
		}),
		'has sql with values in place': within(async (db) => {
			equal(await db.sql`INSERT INTO items (name, price) VALUES (${'a'}, ${2})`, { lastInsertRowId: 1, changes: 1 });
			equal(await db.sql<Item>`SELECT name FROM items WHERE price > ${1}`, [{ name: 'a' }]);
			equal(await db.sql`SELECT name, price FROM items`.values(), [['a', 2]]);
			equal(db.sql`SELECT name FROM items`.firstSync(), { name: 'a' });
			equal(db.sql`SELECT name FROM items`.allSync(), [{ name: 'a' }]);
		}),
		'undoes a transaction that fails': within(async (db) => {
			const add = 'INSERT INTO items (name) VALUES (?)';
			await db.withTransactionAsync(async () => {
				equal([db.isInTransactionSync(), await db.isInTransactionAsync()], [true, true]);
				await db.runAsync(add, 'a');
			});
			const failed = db.withTransactionAsync(async () => {
				await db.runAsync(add, 'b');
				throw new Error('no');
			});
			await fails(() => failed, /no/);
			await fails(
				() =>
					db.withTransactionSync(() => {
						db.runSync(add, 'c');
						throw new Error('never');
					}),
				/never/
			);
			equal(db.isInTransactionSync(), false);
			equal(db.getAllSync('SELECT name FROM items'), [{ name: 'a' }]);
		}),
		'keeps a file, and shares its connection': async () => {
			remove('check.db');
			const db = await SQLite.openDatabaseAsync('check.db');
			const same = SQLite.openDatabaseSync('check.db');
			db.execSync('PRAGMA journal_mode = WAL; CREATE TABLE a (b); INSERT INTO a VALUES (1)');
			equal(await same.getAllAsync('SELECT b FROM a'), [{ b: 1 }]);
			await fails(() => SQLite.deleteDatabaseAsync('check.db'), /currently open/);
			const another = () => SQLite.openDatabaseSync('check.db', { useNewConnection: true });
			if (isWeb) await fails(another, /one connection/);
			else another().closeSync();
			await db.closeAsync();
			equal(same.getAllSync('SELECT b FROM a'), [{ b: 1 }]);
			same.closeSync();
			await fails(() => same.getAllSync('SELECT b FROM a'), /closed/);
			await fails(() => same.getAllAsync('SELECT b FROM a'), /closed/);
			await fails(() => same.closeAsync(), /closed/);
			const later = SQLite.openDatabaseSync('check.db');
			equal(await later.getAllAsync('SELECT b FROM a'), [{ b: 1 }]);
			await later.closeAsync();
			await SQLite.deleteDatabaseAsync('check.db');
			equal(await codeOf(() => SQLite.deleteDatabaseAsync('check.db')), 'ERR_DATABASE_NOT_FOUND');
			if (!isWeb) await fails(() => SQLite.openDatabaseSync('x', {}, '/nowhere'), /unable to open database file/);
		},
		'has a transaction of its own': async () => {
			remove('exclusive.db');
			const db = await SQLite.openDatabaseAsync('exclusive.db');
			await db.execAsync('PRAGMA journal_mode = WAL; CREATE TABLE a (b)');
			await db.withExclusiveTransactionAsync(async (txn) => {
				await txn.runAsync('INSERT INTO a VALUES (?)', 1);
				equal(await db.getAllAsync('SELECT * FROM a'), []);
				await fails(() => db.runAsync('INSERT INTO a VALUES (2)'), /Error code 5: database is locked/);
				equal(db.isInTransactionSync(), false);
			});
			equal(db.getAllSync('SELECT * FROM a'), [{ b: 1 }]);
			await db.closeAsync();
			await SQLite.deleteDatabaseAsync('exclusive.db');
		},
		'keeps async calls in order, with sync ones between': within(async (db) => {
			const add = 'INSERT INTO items (name) VALUES (?)';
			const all: Promise<SQLite.SQLiteRunResult>[] = [];
			for (let at = 0; at < 200; at++) {
				all.push(db.runAsync(add, `async ${at}`));
				if (at % 10 === 0) db.runSync(add, `sync ${at}`);
			}
			const ids = (await Promise.all(all)).map(({ lastInsertRowId }) => lastInsertRowId);
			equal(ids.every((id, at) => !at || id > (ids[at - 1] as number)), true);
			equal(new Set(ids).size, 200);
			equal(value(db, '(SELECT count(*) FROM items)'), 220);
			const names = await db.getAllAsync<Item>(`SELECT name FROM items WHERE name LIKE 'async%' ORDER BY id`);
			equal(names.every(({ name }, at) => name === `async ${at}`), true);
		}),
		'reads at once and in the background': within(async (db) => {
			const series = 'WITH RECURSIVE n(v) AS (SELECT 1 UNION ALL SELECT v + 1 FROM n WHERE v < 3000) SELECT v, ? AS w FROM n';
			const later = [1, 2, 3].map((w) => db.getAllAsync<{ v: number; w: number }>(series, w));
			equal(db.getAllSync(series, 9).length, 3000);
			const found = await Promise.all(later);
			equal(found.map((rows, at) => rows.length === 3000 && rows.every(({ w }) => w === at + 1)), [true, true, true]);
		}),
		'ends a long query': within(async (db) => {
			const forever = 'WITH RECURSIVE n(v) AS (SELECT 1 UNION ALL SELECT v + 1 FROM n) SELECT count(*) FROM n';
			const query = db.getAllAsync(forever);
			const failed = fails(() => query, /Error code 9: interrupted/);
			await new Promise((resolve) => setTimeout(resolve, 100));
			db.interruptSync();
			await failed;
			equal(value(db, '1'), 1);
		}),
		'tells what changes': async () => {
			const events: SQLite.DatabaseChangeEvent[] = [];
			const listener = SQLite.addDatabaseChangeListener((event) => events.push(event));
			const db = memory({ enableChangeListener: true });
			const quiet = memory();
			quiet.runSync(`INSERT INTO items (name) VALUES ('quiet')`);
			await db.runAsync(`INSERT INTO items (name) VALUES ('a'), ('b')`);
			equal(events.length, 2);
			db.runSync(`UPDATE items SET price = 1 WHERE id = 2`);
			db.execSync(`ATTACH ':memory:' AS other; CREATE TABLE other.t (a); INSERT INTO other.t VALUES (1); DELETE FROM items WHERE id = 1`);
			equal(events.length, 2);
			await db.getFirstAsync('SELECT 1');
			const short = events.map(({ databaseName, tableName, rowId, typeId }) =>
				[databaseName, tableName, rowId, typeId].join(' ')
			);
			equal(short, ['main items 1 insert', 'main items 2 insert', 'main items 2 update', 'other t 1 insert', 'main items 1 delete']);
			listener.remove();
			await db.runAsync(`INSERT INTO items (name) VALUES ('c')`);
			equal(events.length, 5);
			db.closeSync();
			quiet.closeSync();
		},
		'copies a database': within(async (db) => {
			db.runSync(`INSERT INTO items (name, picture) VALUES ('a', x'0102')`);
			const bytes = await db.serializeAsync();
			equal(new TextDecoder().decode(bytes.slice(0, 15)), 'SQLite format 3');
			equal(db.serializeSync().length, bytes.length);
			const copy = await SQLite.deserializeDatabaseAsync(bytes);
			equal(copy.getAllSync('SELECT name, picture FROM items'), [{ name: 'a', picture: new Uint8Array([1, 2]) }]);
			copy.runSync(`INSERT INTO items (name) VALUES ('b')`);
			await SQLite.backupDatabaseAsync({ sourceDatabase: copy, destDatabase: db });
			equal(value(db, '(SELECT count(*) FROM items)'), 2);
			copy.execSync(`DELETE FROM items`);
			SQLite.backupDatabaseSync({ sourceDatabase: copy, destDatabase: db });
			equal(value(db, '(SELECT count(*) FROM items)'), 0);
			copy.closeSync();
			const second = SQLite.deserializeDatabaseSync(bytes);
			equal(value(second, '(SELECT count(*) FROM items)'), 1);
			second.closeSync();
			await fails(() => db.serializeSync('nope'), /no database with this name/);
			await fails(() => SQLite.deserializeDatabaseSync(new Uint8Array(5000)).getAllSync('SELECT * FROM a'), /not a database/);
		}),
		'records changes in a session': within(async (db) => {
			const other = memory();
			const session = await db.createSessionAsync();
			await session.attachAsync(null);
			db.runSync(`INSERT INTO items (name) VALUES ('a'), ('b')`);
			await session.enableAsync(false);
			db.runSync(`INSERT INTO items (name) VALUES ('c')`);
			session.enableSync(true);
			const changes = await session.createChangesetAsync();
			const there = other.createSessionSync();
			there.applyChangesetSync(changes);
			equal(other.getAllSync('SELECT name FROM items'), [{ name: 'a' }, { name: 'b' }]);
			const back = session.createInvertedChangesetSync();
			equal(session.invertChangesetSync(changes), back);
			await there.applyChangesetAsync(back);
			equal(other.getAllSync('SELECT name FROM items'), []);
			await session.closeAsync();
			await fails(() => session.createChangesetAsync(), /closed/);
			await fails(() => there.applyChangesetSync(new Uint8Array([1, 2, 3])), /Error code/);
			// One that stays open goes with its database.
			other.closeSync();
		}),
		'closes with statements left': async () => {
			const db = memory();
			db.prepareSync('SELECT 1').executeSync();
			db.closeSync();
			const strict = memory({ finalizeUnusedStatementsBeforeClosing: false });
			const statement = strict.prepareSync('SELECT 1');
			await fails(() => strict.closeSync(), /unfinalized statements/);
			statement.finalizeSync();
			strict.closeSync();
		},
		'ends a transaction after a busy statement': async () => {
			remove('busy.db');
			const a = SQLite.openDatabaseSync('busy.db');
			const b = SQLite.openDatabaseSync('busy.db', { useNewConnection: true });
			a.execSync('CREATE TABLE a (b); BEGIN IMMEDIATE; INSERT INTO a VALUES (1)');
			const statement = b.prepareSync('INSERT INTO a VALUES (2)');
			await fails(() => statement.executeSync(), /locked/);
			a.execSync('COMMIT');
			statement.executeSync();
			statement.finalizeSync();
			equal(a.getAllSync('SELECT b FROM a'), [{ b: 1 }, { b: 2 }]);
			a.closeSync();
			b.closeSync();
			SQLite.deleteDatabaseSync('busy.db');
		},
		'never leaves out a key without a word': async () => {
			await fails(() => SQLite.openDatabaseAsync('a.db', { encryptionKey: '' }), /not empty/);
			await fails(() => SQLite.openDatabaseSync('a.db', { encryptionKey: null as never }), /not empty/);
			await fails(() => SQLite.encryptDatabaseAsync('a.db', {} as never), /not empty/);
			remove('probe.db');
			const code = await codeOf(() => SQLite.openDatabaseSync('probe.db', { encryptionKey }).closeSync());
			console.info(`CHECK NOTE encryption: ${isWeb ? 'none in a browser' : (code ?? 'yes')}`);
			if (code) {
				equal(code, 'ERR_NO_ENCRYPTION');
				equal(await codeOf(() => SQLite.encryptDatabaseAsync('probe.db', { encryptionKey })), code);
				await within((db) => fails(() => db.execSync(`PRAGMA key = 'a'`), /useSQLCipher/))();
				await within((db) => fails(() => db.getAllAsync(`PRAGMA rekey = 'a'`), /useSQLCipher/))();
				// It made no file.
				equal(await codeOf(() => SQLite.deleteDatabaseAsync('probe.db')), 'ERR_DATABASE_NOT_FOUND');
			} else if (isWeb) equal(await SQLite.encryptDatabaseAsync('probe.db', { encryptionKey }), false);
		},
		'encrypts a file': encrypted(async (name) => {
			const db = await SQLite.openDatabaseAsync(name, { encryptionKey });
			equal(JSON.stringify([db.options, db]).includes('0123'), false);
			await db.execAsync(`PRAGMA journal_mode = WAL; CREATE TABLE a (b); INSERT INTO a VALUES (1)`);
			// The connection of the transaction gets the key too.
			await db.withExclusiveTransactionAsync(async (txn) => {
				await txn.runAsync('INSERT INTO a VALUES (?)', 2);
			});
			const same = SQLite.openDatabaseSync(name, { encryptionKey });
			equal(same.nativeDatabase, db.nativeDatabase);
			same.closeSync();
			equal(await codeOf(() => SQLite.openDatabaseAsync(name, { encryptionKey: password })), 'ERR_WRONG_ENCRYPTION_KEY');
			const without = await SQLite.openDatabaseAsync(name);
			await fails(() => without.getAllAsync('SELECT * FROM a'), /not a database/);
			await without.execAsync(`PRAGMA key = "${encryptionKey}"`);
			equal(await without.getAllAsync('SELECT b FROM a'), [{ b: 1 }, { b: 2 }]);
			await without.closeAsync();
			// SQLite opens no copy of a database with WAL in memory.
			await db.execAsync('PRAGMA journal_mode = DELETE');
			const copy = await SQLite.deserializeDatabaseAsync(await db.serializeAsync());
			equal(copy.getAllSync('SELECT b FROM a'), [{ b: 1 }, { b: 2 }]);
			await fails(() => SQLite.backupDatabaseAsync({ sourceDatabase: copy, destDatabase: db }), /not supported/);
			copy.closeSync();
			await db.closeAsync();
		}),
		'encrypts a database that is there': encrypted(async (name) => {
			equal(await SQLite.encryptDatabaseAsync(name, { encryptionKey }), false);
			const plain = await SQLite.openDatabaseAsync(name);
			await plain.execAsync(`PRAGMA journal_mode = WAL; PRAGMA user_version = 7; CREATE TABLE a (b);
				INSERT INTO a VALUES ('x'), ('y'), ('z'); DELETE FROM a WHERE b = 'y';
				CREATE VIRTUAL TABLE notes USING fts5(body); INSERT INTO notes VALUES ('a quick fox')`);
			await fails(() => SQLite.encryptDatabaseAsync(name, { encryptionKey }), /currently open/);
			await plain.closeAsync();
			equal(await SQLite.encryptDatabaseAsync(name, { encryptionKey }), true);
			equal(SQLite.encryptDatabaseSync(name, { encryptionKey }), false);
			const read = async (key: string) => {
				const db = await SQLite.openDatabaseAsync(name, { encryptionKey: key });
				equal(db.getAllSync('SELECT rowid AS id, b FROM a'), [{ id: 1, b: 'x' }, { id: 3, b: 'z' }]);
				equal(db.getAllSync('SELECT rowid AS id FROM notes WHERE notes MATCH ?', 'fox'), [{ id: 1 }]);
				equal(db.getFirstSync('PRAGMA user_version'), { user_version: 7 });
				equal(db.getFirstSync('PRAGMA journal_mode'), { journal_mode: 'wal' });
				await db.closeAsync();
			};
			await read(encryptionKey);
			equal(await codeOf(() => SQLite.encryptDatabaseAsync(name, { encryptionKey: password })), 'ERR_WRONG_ENCRYPTION_KEY');
			equal(await SQLite.encryptDatabaseAsync(name, { encryptionKey: password, oldEncryptionKey: encryptionKey }), true);
			await read(password);
		}),
		'encrypts a key-value store': encrypted(async (name) => {
			const storage = new SQLiteStorage(name, { encryptionKey });
			await storage.setItem('a', '1');
			await storage.multiSet([['b', '2'], ['c', '3']]);
			equal([storage.getItemSync('a'), await storage.getItem('c'), storage.getLengthSync()], ['1', '3', 3]);
			await storage.closeAsync();
			equal(await codeOf(() => new SQLiteStorage(name, { encryptionKey: password }).getItem('a')), 'ERR_WRONG_ENCRYPTION_KEY');
		})
	};
	// A browser has one connection at a time, and cannot end a query.
	const notOnWeb = ['has a transaction of its own', 'ends a long query', 'ends a transaction after a busy statement'];
	const checks = Object.fromEntries(Object.entries(all).filter(([name]) => !isWeb || !notOnWeb.includes(name)));
</script>

<Checks title="sqlite" {checks} />
