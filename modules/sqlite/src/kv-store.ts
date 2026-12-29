import { isWeb } from "#native";
import {
	openDatabaseAsync,
	openDatabaseSync,
	type SQLiteDatabase,
	type SQLiteOpenOptions,
} from "./database.js";

/** Gives the new value from the one before. */
export type SQLiteStorageSetItemUpdateFunction = (prevValue: string | null) => string;

const GET = "SELECT value FROM storage WHERE key = ?";
const SET =
	"INSERT INTO storage (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value";
const REMOVE = "DELETE FROM storage WHERE key = ?";
const KEYS = "SELECT key FROM storage";
const CLEAR = "DELETE FROM storage";
const LENGTH = "SELECT COUNT(*) AS count FROM storage";
const KEY_AT = "SELECT key FROM storage LIMIT 1 OFFSET ?";
const VERSION = "PRAGMA user_version";
/** Each can run again, so a database that was left between them is repaired. */
const CREATE = "CREATE TABLE IF NOT EXISTS storage (key TEXT PRIMARY KEY NOT NULL, value TEXT)";
const SET_VERSION = "PRAGMA user_version = 1";

type Version = { user_version: number };
type Value = { value: string | null };
type Key = { key: string };
type Count = { count: number };

function check(...input: unknown[]): void {
	const [key, value] = input;
	if (typeof key !== "string") {
		throw new Error(
			`[SQLiteStorage] Using ${typeof key} type for key is not supported. Use string instead. Key passed: ${key}`,
		);
	}
	if (input.length > 1 && typeof value !== "string" && typeof value !== "function") {
		throw new Error(
			`[SQLiteStorage] Using ${typeof value} type for value is not supported. Use string instead. Key passed: ${key}. Value passed: ${value}`,
		);
	}
}

/** The place as `Storage.key()` of browsers takes it. `null` is before the first one. */
function offsetOf(index: unknown): number | null {
	const value = Math.floor(Number(index));
	if (!Number.isSafeInteger(value)) return 0;
	return value < 0 ? null : value;
}

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null;

/** Lists join, objects merge, and other values are replaced. */
function merge(target: unknown, source: unknown): unknown {
	if (!isObject(target)) return source;
	if (!isObject(source)) return target;
	const output: Json = { ...target };
	for (const [key, value] of Object.entries(source)) {
		if (Array.isArray(value)) output[key] = ((output[key] as unknown[]) || []).concat(value);
		else if (typeof value === "object") output[key] = merge(target[key], value);
		else output[key] = value;
	}
	return output;
}
const mergeText = (old: string | null, value: string) =>
	old === null ? value : JSON.stringify(merge(JSON.parse(old), JSON.parse(value)));

/** Keeps strings by key, in a database of its own. It has the functions of `AsyncStorage` too. */
export class SQLiteStorage {
	private db: SQLiteDatabase | null = null;
	private opening: Promise<SQLiteDatabase> | undefined;

	/** Functions, so that a storage in the log does not show its key. */
	private readonly connectAsync: () => Promise<SQLiteDatabase>;
	private readonly connectSync: () => SQLiteDatabase;

	/** `encryptionKey` is the one of `openDatabaseAsync`. */
	constructor(databaseName: string, options: Pick<SQLiteOpenOptions, "encryptionKey"> = {}) {
		this.connectAsync = () => openDatabaseAsync(databaseName, options);
		this.connectSync = () => openDatabaseSync(databaseName, options);
	}

	async getItemAsync(key: string): Promise<string | null> {
		check(key);
		const db = await this.open();
		return (await db.getFirstAsync<Value>(GET, key))?.value ?? null;
	}

	async setItemAsync(
		key: string,
		value: string | SQLiteStorageSetItemUpdateFunction,
	): Promise<void> {
		check(key, value);
		if (typeof value === "string") {
			await (await this.open()).runAsync(SET, key, value);
			return;
		}
		await this.change(async (db) => {
			const next = value((await db.getFirstAsync<Value>(GET, key))?.value ?? null);
			check(key, next);
			await db.runAsync(SET, key, next);
		});
	}

	/** Gives whether there was one. */
	async removeItemAsync(key: string): Promise<boolean> {
		check(key);
		return (await (await this.open()).runAsync(REMOVE, key)).changes > 0;
	}

	async getAllKeysAsync(): Promise<string[]> {
		return (await (await this.open()).getAllAsync<Key>(KEYS)).map(({ key }) => key);
	}

	/** Gives whether there was anything. */
	async clearAsync(): Promise<boolean> {
		return (await (await this.open()).runAsync(CLEAR)).changes > 0;
	}

	async closeAsync(): Promise<void> {
		await this.opening?.catch(() => {});
		const { db } = this;
		this.db = null;
		await db?.closeAsync();
	}

	async getLengthAsync(): Promise<number> {
		return (await (await this.open()).getFirstAsync<Count>(LENGTH))?.count ?? 0;
	}

	async getKeyByIndexAsync(index: number): Promise<string | null> {
		const offset = offsetOf(index);
		if (offset === null) return null;
		return (await (await this.open()).getFirstAsync<Key>(KEY_AT, offset))?.key ?? null;
	}

	getItemSync(key: string): string | null {
		check(key);
		return this.openSync().getFirstSync<Value>(GET, key)?.value ?? null;
	}

	setItemSync(key: string, value: string | SQLiteStorageSetItemUpdateFunction): void {
		check(key, value);
		const db = this.openSync();
		if (typeof value === "string") {
			db.runSync(SET, key, value);
			return;
		}
		db.withTransactionSync(() => {
			const next = value(db.getFirstSync<Value>(GET, key)?.value ?? null);
			check(key, next);
			db.runSync(SET, key, next);
		});
	}

	removeItemSync(key: string): boolean {
		check(key);
		return this.openSync().runSync(REMOVE, key).changes > 0;
	}

	getAllKeysSync(): string[] {
		return this.openSync()
			.getAllSync<Key>(KEYS)
			.map(({ key }) => key);
	}

	clearSync(): boolean {
		return this.openSync().runSync(CLEAR).changes > 0;
	}

	closeSync(): void {
		const { db } = this;
		this.db = null;
		db?.closeSync();
	}

	getLengthSync(): number {
		return this.openSync().getFirstSync<Count>(LENGTH)?.count ?? 0;
	}

	getKeyByIndexSync(index: number): string | null {
		const offset = offsetOf(index);
		if (offset === null) return null;
		return this.openSync().getFirstSync<Key>(KEY_AT, offset)?.key ?? null;
	}

	// The names of `@react-native-async-storage/async-storage`.

	async getItem(key: string): Promise<string | null> {
		return this.getItemAsync(key);
	}

	async setItem(key: string, value: string | SQLiteStorageSetItemUpdateFunction): Promise<void> {
		await this.setItemAsync(key, value);
	}

	async removeItem(key: string): Promise<void> {
		await this.removeItemAsync(key);
	}

	async getAllKeys(): Promise<string[]> {
		return this.getAllKeysAsync();
	}

	async clear(): Promise<void> {
		await this.clearAsync();
	}

	/** Puts the JSON of `value` into what is there. */
	async mergeItem(key: string, value: string): Promise<void> {
		check(key, value);
		await this.setItemAsync(key, (old) => mergeText(old, value));
	}

	async multiGet(keys: string[]): Promise<[string, string | null][]> {
		return Promise.all(
			keys.map(
				async (key): Promise<[string, string | null]> => [key, await this.getItemAsync(key)],
			),
		);
	}

	/** Stores all of them, or none if one fails. */
	async multiSet(keyValuePairs: [string, string][]): Promise<void> {
		await this.change(async (db) => {
			for (const [key, value] of keyValuePairs) {
				check(key, value);
				await db.runAsync(SET, key, value);
			}
		});
	}

	async multiRemove(keys: string[]): Promise<void> {
		await this.change(async (db) => {
			for (const key of keys) {
				check(key);
				await db.runAsync(REMOVE, key);
			}
		});
	}

	async multiMerge(keyValuePairs: [string, string][]): Promise<void> {
		await this.change(async (db) => {
			for (const [key, value] of keyValuePairs) {
				check(key, value);
				const old = (await db.getFirstAsync<Value>(GET, key))?.value ?? null;
				await db.runAsync(SET, key, mergeText(old, value));
			}
		});
	}

	async close(): Promise<void> {
		await this.closeAsync();
	}

	private async change(task: (db: SQLiteDatabase) => Promise<void>): Promise<void> {
		const db = await this.open();
		// A browser has one connection to a database.
		if (isWeb) await db.withTransactionAsync(() => task(db));
		else await db.withExclusiveTransactionAsync(task);
	}

	private open(): Promise<SQLiteDatabase> {
		if (this.db) return Promise.resolve(this.db);
		this.opening ??= this.start().finally(() => {
			this.opening = undefined;
		});
		return this.opening;
	}

	private async start(): Promise<SQLiteDatabase> {
		const db = await this.connectAsync();
		await db.execAsync(CREATE);
		if (!(await db.getFirstAsync<Version>(VERSION))?.user_version) await db.execAsync(SET_VERSION);
		// `openSync` was faster. It has the same connection, which counts who closes it.
		if (this.db) await db.closeAsync();
		else this.db = db;
		return this.db;
	}

	private openSync(): SQLiteDatabase {
		if (this.db) return this.db;
		const db = this.connectSync();
		db.execSync(CREATE);
		if (!db.getFirstSync<Version>(VERSION)?.user_version) db.execSync(SET_VERSION);
		this.db = db;
		return db;
	}
}

/** The storage of the app. `AsyncStorage` is its name for code that comes from React Native. */
export const AsyncStorage = new SQLiteStorage("ExpoSQLiteStorage");
export const Storage = AsyncStorage;
export default AsyncStorage;
