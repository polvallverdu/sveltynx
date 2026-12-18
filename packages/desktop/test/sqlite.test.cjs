const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { test } = require("node:test");
const { createSQLite } = require("../sqlite.cjs");

const addon = process.env.SVELTYNX_SQLITE_ADDON;

test("desktop SQLite keeps connection lifetimes, tagged parameters and backups intact", {
	skip: addon ? false : "Build the macOS addon first and set SVELTYNX_SQLITE_ADDON to its path",
}, async (t) => {
	const root = await fs.mkdtemp(path.join(os.tmpdir(), "sveltynx-desktop-sqlite-"));
	t.after(() => fs.rm(root, { recursive: true, force: true }));
	const changes = [];
	const port = createSQLite(
		{ bundle: path.join(root, "bundle", "main.lynx.bundle"), sqlite: path.resolve(addon) },
		(event, value) => changes.push([event, JSON.parse(value)]),
	);
	t.after(() => port.close());
	const call = (method, ...args) => port.methods.get(method)(...args);
	const filename = path.join(port.constants.directory, "fixture.db");
	const options = { enableChangeListener: true, finalizeUnusedStatementsBeforeClosing: false };
	const separate = await call("open", filename, { ...options, useNewConnection: true }, null);
	const database = await call("open", filename, options, null);
	const alias = await call("open", filename, options, null);
	assert.notEqual(database, separate);
	assert.equal(database, alias);
	await call("close", separate);
	await call("close", alias);
	await assert.rejects(call("delete", filename), { nativeCode: "ERR_DELETE_DATABASE" });

	await call("exec", database, "CREATE TABLE t(id INTEGER PRIMARY KEY, label TEXT, bytes BLOB)");
	const put = await call("prepare", database, "INSERT INTO t VALUES(1, $bytes, $data)");
	await call(
		"fetch",
		database,
		put,
		{ $bytes: { $text: ["a", "b"] }, $data: { $bytes: "AP8=" } },
		-1,
		true,
	);
	assert.equal(changes.length, 1);
	assert.equal(changes[0][0], "SQLite.changes");
	assert.deepEqual(changes[0][1][1], ["t", 1, "insert"]);
	assert.deepEqual(
		JSON.parse(await call("query", database, "SELECT label, bytes FROM t", [], -1)).rows,
		[{ label: "YQBi", bytes: "AP8=" }],
	);
	await assert.rejects(call("close", database), { nativeCode: "ERR_INTERNAL_SQLITE_ERROR" });
	await call("finalize", database, put);

	const copy = await call("open", ":memory:", { useNewConnection: true }, null);
	await call("backup", copy, "main", database, "main");
	const image = await call("serialize", copy, "main");
	assert.equal(Buffer.isBuffer(image), true);
	const clone = await call("open", ":memory:", {}, { $bytes: image.toString("base64") });
	const found = JSON.parse(await call("query", clone, "SELECT id FROM t", [], -1));
	assert.deepEqual(found.rows, [{ id: 1 }]);
	await call("close", clone);
	await call("close", copy);
	await call("close", database);
	await call("delete", filename);
	await assert.rejects(call("query", database, "SELECT 1", [], -1), {
		nativeCode: "ERR_ACCESS_CLOSED_RESOURCE",
	});
});
