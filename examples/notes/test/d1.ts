import { Database as Sqlite } from "bun:sqlite";
import fs from "node:fs";
import { connect } from "../src/lib/server/db.ts";
import { user } from "../src/lib/server/schema.ts";

/** D1 as the app uses it, on Bun's SQLite and with the real migrations. */
export function d1(): D1Database {
	const sqlite = new Sqlite(":memory:");
	sqlite.exec("PRAGMA foreign_keys = ON");
	const folder = new URL("../migrations/", import.meta.url);
	for (const file of fs.readdirSync(folder).sort()) {
		if (file.endsWith(".sql")) sqlite.exec(fs.readFileSync(new URL(file, folder), "utf8"));
	}
	const prepare = (text: string, values: unknown[] = []) => {
		// D1 has this limit too.
		if (values.length > 100) throw new Error("too many SQL variables");
		const query = sqlite.query(text);
		const all = () => query.all(...(values as never[]));
		return {
			now: all,
			bind: (...next: unknown[]) =>
				prepare(
					text,
					next.map((it) => (it === undefined ? null : it)),
				),
			all: async () => ({ results: all(), success: true, meta: {} }),
			run: async () => ({ results: all(), success: true, meta: {} }),
			raw: async () => query.values(...(values as never[])),
			first: async () => all()[0] ?? null,
		};
	};
	return {
		prepare,
		async batch(statements: { now(): unknown[] }[]) {
			sqlite.exec("BEGIN");
			try {
				// Nothing else can come in between, as nothing here waits.
				const results = statements.map((it) => ({ results: it.now(), success: true, meta: {} }));
				sqlite.exec("COMMIT");
				return results;
			} catch (error) {
				sqlite.exec("ROLLBACK");
				throw error;
			}
		},
	} as unknown as D1Database;
}

export function database() {
	const db = connect(d1());
	const add = async (id: string, isAnonymous = false, createdAt = new Date()) => {
		await db
			.insert(user)
			.values({ id, name: id, email: `${id}@example.com`, isAnonymous, createdAt });
		return { id, isAnonymous };
	};
	return { db, add };
}

/** R2 as a map. */
export function bucket() {
	const files = new Map<string, ArrayBuffer>();
	return {
		files,
		async get(key: string) {
			const bytes = files.get(key);
			return (bytes ? { body: new Blob([bytes]).stream(), size: bytes.byteLength } : null) as never;
		},
		async put(key: string, bytes: unknown) {
			files.set(key, bytes as ArrayBuffer);
			return null as never;
		},
		async delete(keys: string | string[]) {
			for (const key of [keys].flat()) files.delete(key);
		},
	};
}
