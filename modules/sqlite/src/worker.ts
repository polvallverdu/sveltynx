/** SQLite in a browser, with the calls of `SQLiteModule.kt` and `SQLiteModule.swift`. */
import sqlite3InitModule from "@sqlite.org/sqlite-wasm";
import { NativeError, toBase64 } from "sveltynx/module";
import { type Answer, send } from "./channel.js";
import type { SQLiteWebOptions } from "./native.js";
import type { Call, Message } from "./web.js";

type SQLite = Awaited<ReturnType<typeof sqlite3InitModule>>;
type Pool = Awaited<ReturnType<SQLite["installOpfsSAHPoolVfs"]>>;

interface Options {
	enableChangeListener?: boolean;
	useNewConnection?: boolean;
	finalizeUnusedStatementsBeforeClosing?: boolean;
}

interface Database {
	id: number;
	handle: number;
	path: string;
	options: string;
	finalize: boolean;
	users: number;
	/** 0 is the statement of an empty text. */
	statements: Map<number, number>;
	sessions: Map<number, number>;
	nextId: number;
	changes: unknown[];
	changed: string;
}

const MEMORY = ":memory:";
/** A database has a journal, and SQLite wants a place for a file of its own at times. */
const FILES_EACH = 3;

const closed = () => new NativeError("ERR_ACCESS_CLOSED_RESOURCE", "Access to closed resource");

/** A worker's `self`, of which the types for pages know nothing. */
const scope = globalThis as unknown as {
	postMessage(message: Message): void;
	onmessage: ((event: MessageEvent) => void) | null;
};

let sqlite: SQLite;
let pool: Pool | undefined;
let poolError = "";
const databases = new Map<number, Database>();
let nextId = 1;

/** Files stay in the browser's private folder for the site, which only one page can have. */
async function openPool(): Promise<void> {
	try {
		const options = {
			name: "sveltynx",
			directory: ".sveltynx-sqlite",
			forceReinitIfPreviouslyFailed: true,
		};
		pool = await sqlite.installOpfsSAHPoolVfs(options);
	} catch (error) {
		poolError = error instanceof Error ? error.message : String(error);
	}
}

async function files(): Promise<Pool> {
	// The other page may be closed by now.
	if (!pool) await openPool();
	if (pool) return pool;
	throw new NativeError(
		"ERR_OPEN_DATABASE",
		`The browser does not give SQLite a place for files. Another tab may have it, as one at a time can. ${poolError}`,
	);
}

function failure({ handle }: Database, code: number): NativeError {
	const { capi } = sqlite;
	const isOwn = code === capi.SQLITE_NOMEM || code === capi.SQLITE_MISUSE;
	const text = isOwn ? capi.sqlite3_errstr(code) : capi.sqlite3_errmsg(handle);
	return new NativeError("ERR_INTERNAL_SQLITE_ERROR", `Error code ${code}: ${text}`);
}

function check(database: Database, code: number): void {
	if (code) throw failure(database, code);
}

/** Runs `body` with room for an address, which a C function fills in. */
function pointer(body: (to: number) => number, database: Database): number {
	const { wasm } = sqlite;
	return wasm.scopedAllocCall(() => {
		const to = wasm.scopedAlloc(8);
		wasm.pokePtr(to, 0);
		check(database, body(to));
		return wasm.peekPtr(to);
	});
}

/** The bytes that a C function makes, as a copy. */
function bytes(database: Database, body: (length: number, to: number) => number): Uint8Array {
	const { wasm, capi } = sqlite;
	return wasm.scopedAllocCall(() => {
		const length = wasm.scopedAlloc(8);
		const to = wasm.scopedAlloc(8);
		wasm.poke32(length, 0);
		wasm.pokePtr(to, 0);
		check(database, body(length, to));
		const start = wasm.peekPtr(to);
		const copy = wasm.heap8u().slice(start, start + wasm.peek32(length));
		capi.sqlite3_free(start);
		return copy as Uint8Array;
	});
}

/** Runs `body` with the address of `data`. */
function withBytes<Result>(data: Uint8Array, body: (at: number) => Result): Result {
	const { wasm } = sqlite;
	const at = wasm.allocFromTypedArray(data);
	try {
		return body(at);
	} finally {
		wasm.dealloc(at);
	}
}

const toBytes = (value: unknown) =>
	value instanceof ArrayBuffer ? new Uint8Array(value) : (value as Uint8Array);

function find(id: unknown): Database {
	const database = databases.get(id as number);
	if (!database) throw closed();
	return database;
}

function take(map: Map<number, number>, id: unknown): number {
	const found = map.get(id as number);
	if (found === undefined) throw closed();
	return found;
}

async function open(path: string, options: Options, data: Uint8Array | null): Promise<number> {
	const { capi, wasm } = sqlite;
	const key = JSON.stringify([
		!!options.enableChangeListener,
		!!options.useNewConnection,
		options.finalizeUnusedStatementsBeforeClosing ?? true,
	]);
	if (!data && !options.useNewConnection) {
		for (const database of databases.values()) {
			if (database.path !== path || database.options !== key) continue;
			database.users++;
			return database.id;
		}
	}
	let vfs: string | null = null;
	if (path !== MEMORY) {
		// The files have no locks here, so two connections would break them.
		if ([...databases.values()].some((database) => database.path === path)) {
			throw new NativeError(
				"ERR_OPEN_DATABASE",
				`Could not open database ${path}. In a browser it can have one connection, and it is open with other options`,
			);
		}
		const pool = await files();
		vfs = pool.vfsName;
		await pool.reserveMinimumCapacity((pool.getFileNames().length + 1) * FILES_EACH);
	}
	const database: Database = {
		id: nextId++,
		handle: 0,
		// One made from bytes is its own, and no other `:memory:`.
		path: data ? "" : path,
		options: key,
		finalize: options.finalizeUnusedStatementsBeforeClosing ?? true,
		users: 1,
		statements: new Map(),
		sessions: new Map(),
		nextId: 1,
		changes: [],
		changed: "",
	};
	let code = wasm.scopedAllocCall(() => {
		const to = wasm.scopedAlloc(8);
		wasm.pokePtr(to, 0);
		const flags = capi.SQLITE_OPEN_READWRITE | capi.SQLITE_OPEN_CREATE;
		const opened = capi.sqlite3_open_v2(path, to, flags, vfs as string);
		database.handle = wasm.peekPtr(to);
		return opened;
	});
	if (!code && data) {
		const copy = capi.sqlite3_malloc(data.length || 1);
		if (copy) {
			wasm.heap8u().set(data, copy);
			const flags = capi.SQLITE_DESERIALIZE_FREEONCLOSE | capi.SQLITE_DESERIALIZE_RESIZEABLE;
			const size = data.length;
			code = capi.sqlite3_deserialize(database.handle, "main", copy, size, size, flags);
		} else code = capi.SQLITE_NOMEM;
	}
	if (code) {
		const { message } = failure(database, code);
		capi.sqlite3_close_v2(database.handle);
		throw new NativeError("ERR_OPEN_DATABASE", `Could not open database ${path}. ${message}`);
	}
	if (options.enableChangeListener) watch(database);
	databases.set(database.id, database);
	return database.id;
}

function watch(database: Database): void {
	const { capi } = sqlite;
	const types: Record<number, string> = {
		[capi.SQLITE_INSERT]: "insert",
		[capi.SQLITE_DELETE]: "delete",
		[capi.SQLITE_UPDATE]: "update",
	};
	const hear = (_: unknown, action: number, name: string, table: string, row: bigint) => {
		const { changes } = database;
		if (!changes.length || database.changed !== name) {
			database.changed = name;
			changes.push([name, capi.sqlite3_db_filename(database.handle, name) ?? ""]);
		}
		changes.push([table, Number(row), types[action]]);
	};
	capi.sqlite3_update_hook(database.handle, hear, 0);
}

function close(database: Database): void {
	const { capi } = sqlite;
	if (database.users > 1) {
		database.users--;
		return;
	}
	if (database.finalize) {
		for (const statement of database.statements.values()) capi.sqlite3_finalize(statement);
		database.statements.clear();
	}
	for (const session of database.sessions.values()) capi.sqlite3session_delete(session);
	database.sessions.clear();
	// `close_v2`, which is all this build has, never says that statements are open.
	if ([...database.statements.values()].some((statement) => statement)) {
		throw new NativeError(
			"ERR_INTERNAL_SQLITE_ERROR",
			"Error code 5: unable to close due to unfinalized statements or unfinished backups",
		);
	}
	check(database, capi.sqlite3_close_v2(database.handle));
	databases.delete(database.id);
}

async function remove(path: string): Promise<void> {
	for (const database of databases.values()) {
		if (database.path !== path) continue;
		throw new NativeError(
			"ERR_DELETE_DATABASE",
			`Unable to delete database '${path}' that is currently open. Close it prior to deletion.`,
		);
	}
	if (path === MEMORY) return;
	const pool = await files();
	if (!pool.unlink(path)) {
		throw new NativeError("ERR_DATABASE_NOT_FOUND", `Database '${path}' not found`);
	}
	for (const end of ["-journal", "-wal", "-shm"]) pool.unlink(path + end);
}

function compile(database: Database, sql: string): number {
	const { capi } = sqlite;
	// The length is -1, or this build would compile text only up to a wrong place.
	return pointer((to) => capi.sqlite3_prepare_v3(database.handle, sql, -1, 0, to, null), database);
}

function bindOne(database: Database, statement: number, at: number, value: unknown): void {
	const { capi } = sqlite;
	let code: number;
	if (value === null || value === undefined) code = capi.sqlite3_bind_null(statement, at);
	else if (typeof value === "string") {
		const data = new TextEncoder().encode(value);
		code = capi.sqlite3_bind_text(statement, at, data, data.length, capi.SQLITE_TRANSIENT);
	} else if (typeof value === "boolean") {
		code = capi.sqlite3_bind_int64(statement, at, value ? 1n : 0n);
	} else if (typeof value === "number") {
		code =
			Number.isInteger(value) && Math.abs(value) < 9e18
				? capi.sqlite3_bind_int64(statement, at, BigInt(value))
				: capi.sqlite3_bind_double(statement, at, value);
	} else if (value instanceof ArrayBuffer || ArrayBuffer.isView(value)) {
		const data = toBytes(value);
		code = capi.sqlite3_bind_blob(statement, at, data, data.length, capi.SQLITE_TRANSIENT);
	} else {
		throw new NativeError(
			"ERR_INVALID_BIND_PARAMETER",
			"SQLite cannot take an object as a parameter",
		);
	}
	// As on the phone, one value too many is no error.
	if (code !== capi.SQLITE_RANGE) check(database, code);
}

function bind(database: Database, statement: number, params: unknown): void {
	if (!statement || !params) return;
	if (Array.isArray(params)) {
		params.forEach((value, at) => {
			bindOne(database, statement, at + 1, value);
		});
		return;
	}
	for (const [name, value] of Object.entries(params as object)) {
		const at = sqlite.capi.sqlite3_bind_parameter_index(statement, name);
		if (at > 0) bindOne(database, statement, at, value);
	}
}

/** A value as JSON. A blob is in base64. */
function column(statement: number, at: number): string {
	const { capi, wasm } = sqlite;
	const type = capi.sqlite3_column_type(statement, at);
	switch (type) {
		case capi.SQLITE_INTEGER:
			return String(capi.sqlite3_column_int64(statement, at));
		case capi.SQLITE_FLOAT: {
			const value = capi.sqlite3_column_double(statement, at);
			// JSON has no infinity, and this is read as one.
			if (!Number.isFinite(value)) return value < 0 ? "-1e999" : "1e999";
			return Object.is(value, -0) ? "-0" : String(value);
		}
		case capi.SQLITE_TEXT:
		case capi.SQLITE_BLOB: {
			// Not `column_text`, which stops at a zero.
			const start = capi.sqlite3_column_blob(statement, at);
			const end = start + capi.sqlite3_column_bytes(statement, at);
			const data = wasm.heap8u().slice(start, end) as Uint8Array;
			if (type === capi.SQLITE_BLOB) return `"${toBase64(data)}"`;
			return JSON.stringify(new TextDecoder("utf-8", { ignoreBOM: true }).decode(data));
		}
		default:
			return "null";
	}
}

/** The same JSON as `sq_fetch` of `sveltynx_sqlite.c`. */
function fetch(database: Database, statement: number, limit: number, objects: boolean): string {
	const { capi } = sqlite;
	const rows: string[] = [];
	const blobs: (string | number)[] = [];
	let names: string[] | undefined;
	let shown: number[] = [];
	let code: number = capi.SQLITE_ROW;
	do {
		if (limit !== 0) code = statement ? capi.sqlite3_step(statement) : capi.SQLITE_MISUSE;
		if (code !== capi.SQLITE_ROW && code !== capi.SQLITE_DONE) {
			const error = failure(database, code);
			if ((code & 0xff) === capi.SQLITE_BUSY) capi.sqlite3_reset(statement);
			throw error;
		}
		if (!names) {
			const count = statement ? capi.sqlite3_column_count(statement) : 0;
			const all = Array.from({ length: count }, (_, at) =>
				JSON.stringify(capi.sqlite3_column_name(statement, at)),
			);
			names = all;
			// Of two columns with one name, an object has the last.
			shown = all
				.map((_, at) => at)
				.filter((at) => !objects || all.lastIndexOf(all[at] as string) === at);
		}
		if (code !== capi.SQLITE_ROW || limit === 0) break;
		const values: string[] = [];
		for (const at of shown) {
			const value = column(statement, at);
			values.push(objects ? `${names[at]}:${value}` : value);
			if (capi.sqlite3_column_type(statement, at) === capi.SQLITE_BLOB) {
				blobs.push(rows.length, objects ? (names[at] as string) : at);
			}
		}
		rows.push(objects ? `{${values}}` : `[${values}]`);
	} while (limit < 0 || rows.length < limit);
	const changes = capi.sqlite3_changes(database.handle);
	const last = capi.sqlite3_last_insert_rowid(database.handle);
	return `{"rows":[${rows}],"names":[${names}],"blobs":[${blobs}],"changes":${changes},"lastInsertRowId":${last}}`;
}

type Method = (database: Database, ...args: never[]) => unknown;

/** The calls whose first argument is a database. */
const methods: Record<string, Method> = {
	close,
	inTransaction: ({ handle }) => !sqlite.capi.sqlite3_get_autocommit(handle),
	exec(database, sql: string) {
		check(database, sqlite.capi.sqlite3_exec(database.handle, sql, 0, 0, 0));
	},
	serialize({ handle }, name: string) {
		const { capi } = sqlite;
		if (capi.sqlite3_db_filename(handle, name) === null) {
			throw new NativeError("ERR_INTERNAL_SQLITE_ERROR", "There is no database with this name");
		}
		return capi.sqlite3_js_db_export(handle, name);
	},
	loadExtension() {
		throw new NativeError(
			"ERR_UNSUPPORTED_OPERATION",
			"SQLite cannot load extensions in a browser",
		);
	},
	backup(to, name: string, fromId: number, fromName: string) {
		const { capi } = sqlite;
		const backup = capi.sqlite3_backup_init(to.handle, name, find(fromId).handle, fromName);
		if (!backup) throw failure(to, capi.sqlite3_errcode(to.handle));
		capi.sqlite3_backup_step(backup, -1);
		check(to, capi.sqlite3_backup_finish(backup));
	},

	prepare(database, sql: string) {
		database.statements.set(database.nextId, compile(database, sql));
		return database.nextId++;
	},
	fetch(database, id: number, params: unknown, limit: number, objects: boolean) {
		const statement = take(database.statements, id);
		if (params && statement) {
			sqlite.capi.sqlite3_reset(statement);
			sqlite.capi.sqlite3_clear_bindings(statement);
			bind(database, statement, params);
		}
		return fetch(database, statement, limit, objects);
	},
	query(database, sql: string, params: unknown, limit: number) {
		const statement = compile(database, sql);
		try {
			bind(database, statement, params);
			return fetch(database, statement, limit, true);
		} finally {
			sqlite.capi.sqlite3_finalize(statement);
		}
	},
	reset(database, id: number) {
		const statement = take(database.statements, id);
		if (statement) check(database, sqlite.capi.sqlite3_reset(statement));
	},
	finalize(database, id: number) {
		const statement = take(database.statements, id);
		database.statements.delete(id);
		check(database, sqlite.capi.sqlite3_finalize(statement));
	},

	createSession(database, name: string) {
		const { capi } = sqlite;
		const session = pointer(
			(to) => capi.sqlite3session_create(database.handle, name, to),
			database,
		);
		database.sessions.set(database.nextId, session);
		return database.nextId++;
	},
	closeSession(database, id: number) {
		sqlite.capi.sqlite3session_delete(take(database.sessions, id));
		database.sessions.delete(id);
	},
	attach(database, id: number, table: string | null) {
		const session = take(database.sessions, id);
		check(database, sqlite.capi.sqlite3session_attach(session, table as string));
	},
	enable(database, id: number, enabled: boolean) {
		sqlite.capi.sqlite3session_enable(take(database.sessions, id), enabled ? 1 : 0);
	},
	changeset(database, id: number) {
		const session = take(database.sessions, id);
		return bytes(database, (length, to) =>
			sqlite.capi.sqlite3session_changeset(session, length, to),
		);
	},
	invertedChangeset: (database, id: number) =>
		invert(database, methods.changeset?.(database, id as never) as Uint8Array),
	invert: (database, changeset: Uint8Array) => invert(database, toBytes(changeset)),
	apply(database, changeset: Uint8Array) {
		const { capi } = sqlite;
		const data = toBytes(changeset);
		const replace = () => capi.SQLITE_CHANGESET_REPLACE;
		withBytes(data, (at) => {
			const code = capi.sqlite3changeset_apply(database.handle, data.length, at, 0, replace, 0);
			check(database, code);
		});
	},
};

const invert = (database: Database, changeset: Uint8Array) =>
	withBytes(changeset, (at) =>
		bytes(database, (length, to) =>
			sqlite.capi.sqlite3changeset_invert(changeset.length, at, length, to),
		),
	);

async function run(method: string, args: unknown[]): Promise<unknown> {
	if (method === "open") return open(...(args as Parameters<typeof open>));
	if (method === "delete") return remove(args[0] as string);
	const body = methods[method];
	if (!body) throw new NativeError("ERR_METHOD_MISSING", `SQLite has no "${method}"`);
	const database = find(args[0]);
	try {
		return body(database, ...(args.slice(1) as never[]));
	} finally {
		if (database.changes.length) {
			scope.postMessage({ changes: JSON.stringify(database.changes) });
			database.changes = [];
		}
	}
}

async function answer({ id, method, args, buffer }: Call): Promise<void> {
	let result: Answer;
	try {
		result = { value: await run(method, args) };
	} catch (error) {
		const { code = "ERR_UNEXPECTED", message = String(error) } = error as Partial<NativeError>;
		result = { error: { code, message } };
	}
	if (buffer) send(buffer, result);
	else scope.postMessage({ id, ...result });
}

async function load({ wasmURL }: SQLiteWebOptions): Promise<void> {
	// It takes the options of Emscripten, and its types do not say so.
	const init = sqlite3InitModule as (options: object) => Promise<SQLite>;
	sqlite = await init(wasmURL ? { locateFile: () => wasmURL } : {});
	await openPool();
	scope.postMessage({ ready: true });
}

/** The calls wait for each other, as opening a file takes more than one turn. */
let last: Promise<void>;
scope.onmessage = ({ data }) => {
	last = load(data);
	scope.onmessage = ({ data: call }: MessageEvent<Call>) => {
		// Without SQLite each call fails with what went wrong.
		last = last.then(
			() => answer(call),
			(error) => {
				scope.postMessage({
					id: call.id,
					error: { code: "ERR_LOAD", message: `SQLite could not be loaded. ${error}` },
				});
				throw error;
			},
		);
		last.catch(() => {});
	};
	last.catch(() => {});
};
