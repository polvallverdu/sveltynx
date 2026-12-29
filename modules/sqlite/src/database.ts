import type { Subscription } from "sveltynx/module";
import { defaultDatabaseDirectory, isWeb, native } from "#native";
import {
	bindParams,
	type Rows,
	readRows,
	type SQLiteBindParams,
	type SQLiteRunResult,
	type SQLiteVariadicBindParams,
} from "./rows.js";
import { SQLiteSession } from "./session.js";
import { SQLiteStatement } from "./statement.js";
import { SQLiteTaggedQuery } from "./tagged-query.js";

export interface SQLiteOpenOptions {
	/** Tells `addDatabaseChangeListener` about the rows that change. It is `false` without this. */
	enableChangeListener?: boolean;
	/** Two that open the same database share a connection. With this, this one has its own. */
	useNewConnection?: boolean;
	/** Whether closing frees the statements that are left, instead of failing. It is `true` without this. */
	finalizeUnusedStatementsBeforeClosing?: boolean;
	/**
	 * Encrypts the file, as SQLCipher 4 does it. The app needs `sqlite: { useSQLCipher: true }` in
	 * `sveltynx.config.js`, and fails without it. A key that does not open the file fails here too, with
	 * the code `ERR_WRONG_ENCRYPTION_KEY`. A browser does nothing with it.
	 *
	 * `x'…'` with 64 hex digits is a key as it is, and opens at once. Any other text is a password, and
	 * making the key of it takes a part of a second for each connection.
	 */
	encryptionKey?: string;
}

/** Away from `options`, so that a database in the log does not show its key. */
const keys = new WeakMap<SQLiteDatabase, string>();

/** An empty key or `null` from a failed read would leave the file open to all, without a word. */
function check(name: string, key: unknown): void {
	if (key !== undefined && (typeof key !== "string" || !key)) {
		throw new TypeError(`${name} has to be a text that is not empty`);
	}
}

/** The options for the phone's side, those that everyone may see, and the key. */
function split({ encryptionKey, ...options }: SQLiteOpenOptions) {
	check("encryptionKey", encryptionKey);
	const hasKey = encryptionKey !== undefined && !isWeb;
	return { sent: hasKey ? { ...options, encryptionKey } : options, options, key: encryptionKey };
}

function make(path: string, { options, key }: ReturnType<typeof split>, id: number) {
	const database = new SQLiteDatabase(path, options, id);
	if (key !== undefined) keys.set(database, key);
	return database;
}

const result = ({ lastInsertRowId, changes }: Rows): SQLiteRunResult => ({
	lastInsertRowId,
	changes,
});

/**
 * A database. The functions that end in `Sync` block the screen while they run. The others run one
 * after the other, away from it.
 */
export class SQLiteDatabase {
	constructor(
		readonly databasePath: string,
		readonly options: SQLiteOpenOptions,
		/** Its number on the phone's side. */
		readonly nativeDatabase: number,
	) {}

	isInTransactionAsync(): Promise<boolean> {
		return native.callAsync("inTransaction", this.nativeDatabase);
	}

	closeAsync(): Promise<void> {
		return native.callAsync("close", this.nativeDatabase);
	}

	/** Runs all the queries of a text. Nothing escapes values in it, so use `runAsync` for those. */
	execAsync(source: string): Promise<void> {
		return native.callAsync("exec", this.nativeDatabase, source);
	}

	/** The database as bytes, which `deserializeDatabaseAsync` opens. They are never encrypted. */
	serializeAsync(databaseName = "main"): Promise<Uint8Array> {
		return native.callAsync("serialize", this.nativeDatabase, databaseName);
	}

	/** Compiles a query, to run it many times. `finalizeAsync` frees it. */
	async prepareAsync(source: string): Promise<SQLiteStatement> {
		const { nativeDatabase } = this;
		return new SQLiteStatement(
			nativeDatabase,
			await native.callAsync("prepare", nativeDatabase, source),
		);
	}

	/** Records what changes, from now on. */
	async createSessionAsync(dbName = "main"): Promise<SQLiteSession> {
		const { nativeDatabase } = this;
		return new SQLiteSession(
			nativeDatabase,
			await native.callAsync("createSession", nativeDatabase, dbName),
		);
	}

	loadExtensionAsync(libPath: string, entryPoint?: string): Promise<void> {
		return native.callAsync("loadExtension", this.nativeDatabase, libPath, entryPoint);
	}

	/**
	 * Runs `task` in a transaction, which is undone if it throws. Every other query that runs on this
	 * database in the meantime is in it too. `withExclusiveTransactionAsync` keeps them out.
	 */
	async withTransactionAsync(task: () => Promise<void>): Promise<void> {
		try {
			await this.execAsync("BEGIN");
			await task();
			await this.execAsync("COMMIT");
		} catch (error) {
			// SQLite may have undone it on its own, and the first error is the one to tell.
			await this.execAsync("ROLLBACK").catch(() => {});
			throw error;
		}
	}

	/** Runs `task` in a transaction on a connection of its own, which `task` gets. */
	async withExclusiveTransactionAsync(task: (txn: Transaction) => Promise<void>): Promise<void> {
		if (isWeb) throw new Error("withExclusiveTransactionAsync is not supported on web");
		const transaction = await Transaction.createAsync(this);
		try {
			await transaction.withTransactionAsync(() => task(transaction));
		} finally {
			await transaction.closeAsync();
		}
	}

	isInTransactionSync(): boolean {
		return native.call("inTransaction", this.nativeDatabase);
	}

	/** Ends the query that runs now, which fails. */
	interruptSync(): void {
		native.call("interrupt", this.nativeDatabase);
	}

	closeSync(): void {
		native.call("close", this.nativeDatabase);
	}

	/** Runs all the queries of a text. Nothing escapes values in it, so use `runSync` for those. */
	execSync(source: string): void {
		native.call("exec", this.nativeDatabase, source);
	}

	/** The database as bytes, which `deserializeDatabaseSync` opens. They are never encrypted. */
	serializeSync(databaseName = "main"): Uint8Array {
		return native.call("serialize", this.nativeDatabase, databaseName);
	}

	/** Compiles a query, to run it many times. `finalizeSync` frees it. */
	prepareSync(source: string): SQLiteStatement {
		const { nativeDatabase } = this;
		return new SQLiteStatement(nativeDatabase, native.call("prepare", nativeDatabase, source));
	}

	/** Records what changes, from now on. */
	createSessionSync(dbName = "main"): SQLiteSession {
		const { nativeDatabase } = this;
		return new SQLiteSession(nativeDatabase, native.call("createSession", nativeDatabase, dbName));
	}

	loadExtensionSync(libPath: string, entryPoint?: string): void {
		native.call("loadExtension", this.nativeDatabase, libPath, entryPoint);
	}

	/** Runs `task` in a transaction, which is undone if it throws. */
	withTransactionSync(task: () => void): void {
		try {
			this.execSync("BEGIN");
			task();
			this.execSync("COMMIT");
		} catch (error) {
			try {
				this.execSync("ROLLBACK");
			} catch {
				// SQLite may have undone it on its own, and the first error is the one to tell.
			}
			throw error;
		}
	}

	/**
	 * A query with its values in place: `` await db.sql<User>`SELECT * FROM users WHERE age > ${21}` ``.
	 * They go as parameters.
	 */
	sql = <T = unknown>(strings: TemplateStringsArray, ...values: unknown[]): SQLiteTaggedQuery<T> =>
		new SQLiteTaggedQuery<T>(this, strings, values);

	/**
	 * A whole query in one call. It stops after `limit` rows, or at the end with -1. SQLite counts the
	 * changes of a query with `RETURNING` only at its end.
	 */
	private async queryAsync(source: string, params: unknown[], limit: number): Promise<Rows> {
		return readRows(
			await native.callAsync("query", this.nativeDatabase, source, bindParams(params), limit),
		);
	}

	private querySync(source: string, params: unknown[], limit: number): Rows {
		return readRows(native.call("query", this.nativeDatabase, source, bindParams(params), limit));
	}

	/** Runs a query that changes something. */
	runAsync(source: string, params: SQLiteBindParams): Promise<SQLiteRunResult>;
	runAsync(source: string, ...params: SQLiteVariadicBindParams): Promise<SQLiteRunResult>;
	async runAsync(source: string, ...params: unknown[]): Promise<SQLiteRunResult> {
		return result(await this.queryAsync(source, params, -1));
	}

	/** The first row, or `null`. */
	getFirstAsync<T>(source: string, params: SQLiteBindParams): Promise<T | null>;
	getFirstAsync<T>(source: string, ...params: SQLiteVariadicBindParams): Promise<T | null>;
	async getFirstAsync<T>(source: string, ...params: unknown[]): Promise<T | null> {
		return ((await this.queryAsync(source, params, 1)).rows[0] ?? null) as T | null;
	}

	/** The rows one at a time, for `for await`. `getAllAsync` is faster when they all fit in memory. */
	getEachAsync<T>(source: string, params: SQLiteBindParams): AsyncIterableIterator<T>;
	getEachAsync<T>(source: string, ...params: SQLiteVariadicBindParams): AsyncIterableIterator<T>;
	getEachAsync<T>(source: string, ...params: unknown[]): AsyncIterableIterator<T> {
		let statement: SQLiteStatement | undefined;
		let started: Promise<AsyncIterator<T>> | undefined;
		let isOver = false;
		const start = async () => {
			statement = await this.prepareAsync(source);
			return statement.executeAsync<T>(...(params as SQLiteVariadicBindParams));
		};
		const finish = async () => {
			if (isOver) return;
			isOver = true;
			await statement?.finalizeAsync();
		};
		// Not a generator: after a `break` the phone's engine does not wait for its `finally`, which
		// could then come after the database is closed. This frees the statement at once.
		return {
			[Symbol.asyncIterator]() {
				return this;
			},
			async next() {
				if (isOver) return { done: true, value: undefined };
				try {
					started ??= start();
					const row = await (await started).next();
					if (row.done) await finish();
					return row;
				} catch (error) {
					await finish().catch(() => {});
					throw error;
				}
			},
			async return(value?: unknown) {
				await finish();
				return { done: true, value };
			},
		};
	}

	/** Every row. */
	getAllAsync<T>(source: string, params: SQLiteBindParams): Promise<T[]>;
	getAllAsync<T>(source: string, ...params: SQLiteVariadicBindParams): Promise<T[]>;
	async getAllAsync<T>(source: string, ...params: unknown[]): Promise<T[]> {
		return (await this.queryAsync(source, params, -1)).rows as T[];
	}

	/** Runs a query that changes something. */
	runSync(source: string, params: SQLiteBindParams): SQLiteRunResult;
	runSync(source: string, ...params: SQLiteVariadicBindParams): SQLiteRunResult;
	runSync(source: string, ...params: unknown[]): SQLiteRunResult {
		return result(this.querySync(source, params, -1));
	}

	/** The first row, or `null`. */
	getFirstSync<T>(source: string, params: SQLiteBindParams): T | null;
	getFirstSync<T>(source: string, ...params: SQLiteVariadicBindParams): T | null;
	getFirstSync<T>(source: string, ...params: unknown[]): T | null {
		return (this.querySync(source, params, 1).rows[0] ?? null) as T | null;
	}

	/** The rows one at a time, for `for`. */
	getEachSync<T>(source: string, params: SQLiteBindParams): IterableIterator<T>;
	getEachSync<T>(source: string, ...params: SQLiteVariadicBindParams): IterableIterator<T>;
	*getEachSync<T>(source: string, ...params: unknown[]): IterableIterator<T> {
		const statement = this.prepareSync(source);
		try {
			yield* statement.executeSync<T>(...(params as SQLiteVariadicBindParams));
		} finally {
			statement.finalizeSync();
		}
	}

	/** Every row. */
	getAllSync<T>(source: string, params: SQLiteBindParams): T[];
	getAllSync<T>(source: string, ...params: SQLiteVariadicBindParams): T[];
	getAllSync<T>(source: string, ...params: unknown[]): T[] {
		return this.querySync(source, params, -1).rows as T[];
	}
}

/** The database in a transaction of `withExclusiveTransactionAsync`. */
class Transaction extends SQLiteDatabase {
	static async createAsync(database: SQLiteDatabase): Promise<Transaction> {
		const { databasePath } = database;
		const encryptionKey = keys.get(database);
		const { sent, options } = split({
			...database.options,
			useNewConnection: true,
			...(encryptionKey !== undefined && { encryptionKey }),
		});
		return new Transaction(
			databasePath,
			options,
			await native.callAsync("open", databasePath, sent, null),
		);
	}
}

const MEMORY = ":memory:";

function pathOf(databaseName: string, directory: string | null = defaultDatabaseDirectory): string {
	if (databaseName === MEMORY) return databaseName;
	const folder = directory ?? native.call<string>("directory");
	return `${folder.replace(/\/*$/, "")}/${databaseName.replace(/^\/+/, "")}`;
}

/** Extensions for `loadExtensionAsync` that come with the app. There are none. */
export const bundledExtensions: Record<
	string,
	{ libPath: string; entryPoint: string } | undefined
> = {};

/** Opens a database, or makes it. `:memory:` is one that is gone when it closes. */
export async function openDatabaseAsync(
	databaseName: string,
	options: SQLiteOpenOptions = {},
	directory?: string,
): Promise<SQLiteDatabase> {
	const path = pathOf(databaseName, directory);
	const own = split(options);
	return make(path, own, await native.callAsync("open", path, own.sent, null));
}

export function openDatabaseSync(
	databaseName: string,
	options: SQLiteOpenOptions = {},
	directory?: string,
): SQLiteDatabase {
	const path = pathOf(databaseName, directory);
	const own = split(options);
	return make(path, own, native.call("open", path, own.sent, null));
}

/** Opens a copy in memory of what `serializeAsync` gave. */
export async function deserializeDatabaseAsync(
	serializedData: Uint8Array,
	options: SQLiteOpenOptions = {},
): Promise<SQLiteDatabase> {
	const own = split(options);
	return make(MEMORY, own, await native.callAsync("open", MEMORY, own.sent, serializedData));
}

export function deserializeDatabaseSync(
	serializedData: Uint8Array,
	options: SQLiteOpenOptions = {},
): SQLiteDatabase {
	const own = split(options);
	return make(MEMORY, own, native.call("open", MEMORY, own.sent, serializedData));
}

/** Deletes a database and its files. It fails if the database is open, or is not there. */
export async function deleteDatabaseAsync(databaseName: string, directory?: string): Promise<void> {
	await native.callAsync("delete", pathOf(databaseName, directory));
}

export function deleteDatabaseSync(databaseName: string, directory?: string): void {
	native.call("delete", pathOf(databaseName, directory));
}

export interface SQLiteEncryptOptions {
	/** The key that the database gets, as `encryptionKey` of `openDatabaseAsync` takes it. */
	encryptionKey: string;
	/** The key that it has, to change it. */
	oldEncryptionKey?: string;
}

/** What `encrypt` of the phone's side takes. Null if there is nothing that could be encrypted. */
function encryption(
	databaseName: string,
	{ encryptionKey, oldEncryptionKey }: SQLiteEncryptOptions,
	directory: string | undefined,
): [path: string, key: string, oldKey: string | null] | null {
	check("encryptionKey", encryptionKey ?? null);
	check("oldEncryptionKey", oldEncryptionKey);
	if (isWeb || databaseName === MEMORY) return null;
	return [pathOf(databaseName, directory), encryptionKey, oldEncryptionKey ?? null];
}

/**
 * Encrypts a database that is there without encryption, or changes its key. Call it before each time
 * that the app opens the database: one that has the key already, or that is not there yet, is left as
 * it is. Gives whether it did anything.
 *
 * It writes an encrypted copy, reads it, and then puts it in the place of the database. If the app ends
 * in the middle, the database is what it was. For that time the phone needs room for both. It fails if
 * the database is open.
 */
export async function encryptDatabaseAsync(
	databaseName: string,
	options: SQLiteEncryptOptions,
	directory?: string,
): Promise<boolean> {
	const args = encryption(databaseName, options, directory);
	return args !== null && native.callAsync<boolean>("encrypt", ...args);
}

export function encryptDatabaseSync(
	databaseName: string,
	options: SQLiteEncryptOptions,
	directory?: string,
): boolean {
	const args = encryption(databaseName, options, directory);
	return args !== null && native.call<boolean>("encrypt", ...args);
}

interface Backup {
	sourceDatabase: SQLiteDatabase;
	/** `main` without this, or the name of an attached database. */
	sourceDatabaseName?: string;
	destDatabase: SQLiteDatabase;
	destDatabaseName?: string;
}

/** Copies a database over another. Both are encrypted, or none is. */
export function backupDatabaseAsync({
	sourceDatabase,
	sourceDatabaseName = "main",
	destDatabase,
	destDatabaseName = "main",
}: Backup): Promise<void> {
	return native.callAsync(
		"backup",
		destDatabase.nativeDatabase,
		destDatabaseName,
		sourceDatabase.nativeDatabase,
		sourceDatabaseName,
	);
}

export function backupDatabaseSync({
	sourceDatabase,
	sourceDatabaseName = "main",
	destDatabase,
	destDatabaseName = "main",
}: Backup): void {
	native.call(
		"backup",
		destDatabase.nativeDatabase,
		destDatabaseName,
		sourceDatabase.nativeDatabase,
		sourceDatabaseName,
	);
}

export type DatabaseChangeEvent = {
	/** `main`, or the name of an attached database. */
	databaseName: string;
	databaseFilePath: string;
	tableName: string;
	rowId: number;
	typeId: "insert" | "update" | "delete";
};

/** Hears about each row that changes in databases opened with `enableChangeListener`. */
export function addDatabaseChangeListener(
	listener: (event: DatabaseChangeEvent) => void,
): Subscription {
	return native.on<string>("changes", (text) => {
		let [databaseName, databaseFilePath] = ["", ""];
		const errors: unknown[] = [];
		// A pair is a database, and the rows after it are its own.
		for (const change of JSON.parse(text) as (
			| [string, string]
			| [string, number, DatabaseChangeEvent["typeId"]]
		)[]) {
			if (change.length === 2) [databaseName, databaseFilePath] = change;
			else {
				const [tableName, rowId, typeId] = change;
				try {
					listener({ databaseName, databaseFilePath, tableName, rowId, typeId });
				} catch (error) {
					errors.push(error);
				}
			}
		}
		if (errors.length) throw errors[0];
	});
}
