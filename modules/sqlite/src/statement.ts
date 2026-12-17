import { native } from "#native";
import {
	bindParams,
	type Rows,
	readRows,
	type SQLiteBindParams,
	type SQLiteRunResult,
	type SQLiteVariadicBindParams,
} from "./rows.js";

type ValuesOf<T extends object> = T[keyof T][];

/** What `executeAsync` gives: the rows, one at a time with `for await`, or all at once. */
export interface SQLiteExecuteAsyncResult<T> extends AsyncIterableIterator<T>, SQLiteRunResult {
	/** The first row. It fails if rows were read before, unless `resetAsync` ran since. */
	getFirstAsync(): Promise<T | null>;
	/** Every row. It fails if rows were read before, unless `resetAsync` ran since. */
	getAllAsync(): Promise<T[]>;
	/** Goes back to the first row. */
	resetAsync(): Promise<void>;
}

/** What `executeSync` gives: the rows, one at a time with `for`, or all at once. */
export interface SQLiteExecuteSyncResult<T> extends IterableIterator<T>, SQLiteRunResult {
	/** The first row. It fails if rows were read before, unless `resetSync` ran since. */
	getFirstSync(): T | null;
	/** Every row. It fails if rows were read before, unless `resetSync` ran since. */
	getAllSync(): T[];
	/** Goes back to the first row. */
	resetSync(): void;
}

/**
 * Where the reading of one run is. A run gives its first row with it. SQLite starts a statement again
 * after its last row, which would do its changes twice, so nothing steps when there are no more.
 */
class Cursor {
	private first: unknown[] = [];
	private hasRows = false;
	private isOver = false;
	private isRead = false;

	constructor(private readonly isCurrent: () => boolean) {}

	start({ rows }: Rows): void {
		this.first = rows;
		this.hasRows = rows.length > 0;
		this.isOver = !this.hasRows;
	}

	/** Before the first row is read. */
	begin(what: string, reset: string): void {
		if (this.isRead) {
			throw new Error(
				`The SQLite cursor has been shifted and is unable to retrieve ${what} without being reset. Invoke \`${reset}()\` to reset the cursor first if you want to retrieve ${what}.`,
			);
		}
		this.isRead = true;
	}

	/** The row that came with the run, in a list, or an empty one. */
	take(): unknown[] {
		const rows = this.first;
		this.first = [];
		return rows;
	}

	/** Whether SQLite has more rows. */
	hasMore(): boolean {
		if (this.isOver) return false;
		this.check();
		return true;
	}

	/** Takes what SQLite gave, of the `limit` rows that were asked for. */
	add({ rows }: Rows, limit: number): unknown[] {
		this.isOver = rows.length !== limit;
		return rows;
	}

	check(): void {
		if (this.isCurrent()) return;
		throw new Error(
			"This result is no longer readable because the prepared statement ran again. Read a result to its end before you run the same statement again, or prepare a statement for each reader.",
		);
	}

	reset(): void {
		this.first = [];
		this.isOver = !this.hasRows;
		this.isRead = false;
	}
}

/** A query that SQLite has compiled, to run it many times. */
export class SQLiteStatement {
	private run: object | undefined;

	constructor(
		private readonly nativeDatabase: number,
		private readonly nativeStatement: number,
	) {}

	/** A statement has one place in its rows, so a new run ends the results of those before. */
	private cursor(): Cursor {
		const run = {};
		this.run = run;
		return new Cursor(() => this.run === run);
	}

	/** Runs the statement. A row is an object with the names of the columns. */
	executeAsync<T>(params: SQLiteBindParams): Promise<SQLiteExecuteAsyncResult<T>>;
	executeAsync<T>(...params: SQLiteVariadicBindParams): Promise<SQLiteExecuteAsyncResult<T>>;
	executeAsync<T>(...params: unknown[]): Promise<SQLiteExecuteAsyncResult<T>> {
		return this.startAsync(params, true);
	}

	/** Like `executeAsync`, but a row is a list of values. */
	executeForRawResultAsync<T extends object>(
		params: SQLiteBindParams,
	): Promise<SQLiteExecuteAsyncResult<ValuesOf<T>>>;
	executeForRawResultAsync<T extends object>(
		...params: SQLiteVariadicBindParams
	): Promise<SQLiteExecuteAsyncResult<ValuesOf<T>>>;
	executeForRawResultAsync<T extends object>(
		...params: unknown[]
	): Promise<SQLiteExecuteAsyncResult<ValuesOf<T>>> {
		return this.startAsync(params, false);
	}

	private async startAsync<T>(
		params: unknown[],
		objects: boolean,
	): Promise<SQLiteExecuteAsyncResult<T>> {
		const { nativeDatabase, nativeStatement } = this;
		const step = async (from: unknown[] | null, limit: number) =>
			readRows(
				await native.callAsync(
					"fetch",
					nativeDatabase,
					nativeStatement,
					from && bindParams(from),
					limit,
					objects,
				),
			);
		const cursor = this.cursor();
		const started = await step(params, 1);
		cursor.start(started);

		async function* rows(): AsyncIterableIterator<T> {
			cursor.begin("the rows", "resetAsync");
			for (const row of cursor.take()) yield row as T;
			while (cursor.hasMore()) {
				for (const row of cursor.add(await step(null, 1), 1)) yield row as T;
			}
		}
		return Object.assign(rows(), {
			lastInsertRowId: started.lastInsertRowId,
			changes: started.changes,
			async getFirstAsync() {
				cursor.begin("the first row", "resetAsync");
				const [row] = cursor.take();
				if (row !== undefined) return row as T;
				if (!cursor.hasMore()) return null;
				return (cursor.add(await step(null, 1), 1)[0] ?? null) as T | null;
			},
			async getAllAsync() {
				cursor.begin("all rows", "resetAsync");
				const found = cursor.take();
				if (!cursor.hasMore()) return found as T[];
				return found.concat(cursor.add(await step(null, -1), -1)) as T[];
			},
			async resetAsync() {
				cursor.check();
				await native.callAsync("reset", nativeDatabase, nativeStatement);
				cursor.reset();
			},
		});
	}

	getColumnNamesAsync(): Promise<string[]> {
		return native
			.callAsync<string>("fetch", this.nativeDatabase, this.nativeStatement, null, 0, false)
			.then((text) => readRows(text).names);
	}

	/** Frees the statement, which cannot run after. An error is the one of its last run. */
	finalizeAsync(): Promise<void> {
		return native.callAsync("finalize", this.nativeDatabase, this.nativeStatement);
	}

	/** Runs the statement while the screen waits. A row is an object with the names of the columns. */
	executeSync<T>(params: SQLiteBindParams): SQLiteExecuteSyncResult<T>;
	executeSync<T>(...params: SQLiteVariadicBindParams): SQLiteExecuteSyncResult<T>;
	executeSync<T>(...params: unknown[]): SQLiteExecuteSyncResult<T> {
		return this.startSync(params, true);
	}

	/** Like `executeSync`, but a row is a list of values. */
	executeForRawResultSync<T extends object>(
		params: SQLiteBindParams,
	): SQLiteExecuteSyncResult<ValuesOf<T>>;
	executeForRawResultSync<T extends object>(
		...params: SQLiteVariadicBindParams
	): SQLiteExecuteSyncResult<ValuesOf<T>>;
	executeForRawResultSync<T extends object>(
		...params: unknown[]
	): SQLiteExecuteSyncResult<ValuesOf<T>> {
		return this.startSync(params, false);
	}

	private startSync<T>(params: unknown[], objects: boolean): SQLiteExecuteSyncResult<T> {
		const { nativeDatabase, nativeStatement } = this;
		const step = (from: unknown[] | null, limit: number) =>
			readRows(
				native.call(
					"fetch",
					nativeDatabase,
					nativeStatement,
					from && bindParams(from),
					limit,
					objects,
				),
			);
		const cursor = this.cursor();
		const started = step(params, 1);
		cursor.start(started);

		function* rows(): IterableIterator<T> {
			cursor.begin("the rows", "resetSync");
			for (const row of cursor.take()) yield row as T;
			while (cursor.hasMore()) {
				for (const row of cursor.add(step(null, 1), 1)) yield row as T;
			}
		}
		return Object.assign(rows(), {
			lastInsertRowId: started.lastInsertRowId,
			changes: started.changes,
			getFirstSync() {
				cursor.begin("the first row", "resetSync");
				const [row] = cursor.take();
				if (row !== undefined) return row as T;
				if (!cursor.hasMore()) return null;
				return (cursor.add(step(null, 1), 1)[0] ?? null) as T | null;
			},
			getAllSync() {
				cursor.begin("all rows", "resetSync");
				const found = cursor.take();
				if (!cursor.hasMore()) return found as T[];
				return found.concat(cursor.add(step(null, -1), -1)) as T[];
			},
			resetSync() {
				cursor.check();
				native.call("reset", nativeDatabase, nativeStatement);
				cursor.reset();
			},
		});
	}

	getColumnNamesSync(): string[] {
		return readRows(native.call("fetch", this.nativeDatabase, this.nativeStatement, null, 0, false))
			.names;
	}

	/** Frees the statement, which cannot run after. An error is the one of its last run. */
	finalizeSync(): void {
		native.call("finalize", this.nativeDatabase, this.nativeStatement);
	}
}
