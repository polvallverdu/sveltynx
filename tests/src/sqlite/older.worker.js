import sqlite3InitModule from "@sqlite.org/sqlite-wasm";

self.onmessage = async ({ data: sql }) => {
	try {
		const sqlite = await sqlite3InitModule();
		const pool = await sqlite.installOpfsSAHPoolVfs({
			name: "sveltynx",
			directory: ".sveltynx-sqlite",
		});
		await pool.reserveMinimumCapacity(6);
		const db = new pool.OpfsSAHPoolDb("/older.db");
		self.postMessage({ rows: db.exec(sql, { returnValue: "resultRows", rowMode: "object" }) });
	} catch (error) {
		self.postMessage({ error: String(error) });
	}
};
