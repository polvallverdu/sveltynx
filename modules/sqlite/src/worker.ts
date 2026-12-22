/** SQLite in a browser, with the calls of `SQLiteModule.kt` and `SQLiteModule.swift`. */
import sqlite3InitModule from "@sqlite.org/sqlite-wasm";
import { NativeError, toBase64 } from "sveltynx/module";
import { usesFiles } from "./calls.js";
import { type Answer, isGivenUp, send } from "./channel.js";
import { Pool, VFS } from "./pool.js";
import type { Call, Message, Opened, PageNews, Start } from "./web.js";

type SQLite = Awaited<ReturnType<typeof sqlite3InitModule>>;

interface Options {
	enableChangeListener?: boolean;
	useNewConnection?: boolean;
	finalizeUnusedStatementsBeforeClosing?: boolean;
}

interface Statement {
	/** 0 is the statement of an empty text. */
	handle: number;
	/** Whether its rows are objects, and not lists. */
	objects: boolean;
	/** The rows that were read before the page asked for them. See `readAhead`. */
	ahead: Ahead | undefined;
	/** Why it has no more rows, if a transaction was undone in the middle of them. */
	undone: string | undefined;
}

interface Ahead {
	rows: Row[];
	isOver: boolean;
	error: unknown;
}

interface Row {
	text: string;
	/** The columns with bytes. */
	blobs: (string | number)[];
}

interface Database {
	id: number;
	handle: number;
	path: string;
	/** Whether it is in the browser's files, which other tabs use too. */
	isFile: boolean;
	options: string;
	finalize: boolean;
	users: number;
	statements: Map<number, Statement>;
	sessions: Map<number, number>;
	nextId: number;
	hears: boolean;
	/** For this page, after each call. */
	changes: Changes;
	/** For the other tabs, once they can read them. */
	committed: Changes;
	isInTransaction: boolean;
	/** Why its transaction was undone, until the page ends it or begins another. */
	undone: string | undefined;
}

const MEMORY = ":memory:";
/** How many rows a tab reads before the page asks, for the turn of another. */
const READ_AHEAD = 100_000;

const closed = () => new NativeError("ERR_ACCESS_CLOSED_RESOURCE", "Access to closed resource");

/** A worker's `self`, of which the types for pages know nothing. */
const scope = globalThis as unknown as {
	postMessage(message: Message): void;
	onmessage: ((event: MessageEvent) => void) | null;
};

/** The text that `addDatabaseChangeListener` reads: a pair is a database, and its rows come after. */
class Changes {
	private list: unknown[] = [];
	private last = "";
	readonly files = new Set<string>();

	add(name: string, file: string, change: unknown[]): void {
		if (!this.list.length || this.last !== name) this.list.push([name, file]);
		this.last = name;
		this.files.add(file);
		this.list.push(change);
	}

	get isEmpty(): boolean {
		return !this.list.length;
	}

	take(): { changes: string; files: string[] } {
		const taken = { changes: JSON.stringify(this.list), files: [...this.files] };
		this.clear();
		return taken;
	}

	clear(): void {
		this.list = [];
		this.files.clear();
	}
}

let sqlite: SQLite;
let pool: Pool;
const databases = new Map<number, Database>();
let nextId = 1;

/** What tabs tell each other. */
type News = "wanted" | { changes: string; files: string[] };

/**
 * How long a tab can go on when another waits, at least. Not each query is a turn, as one costs some
 * milliseconds. In Firefox it can be many, on a slow disk, and then a turn is longer.
 */
const TURN = 20;
/** How long a tab that nobody sees keeps the files, as the browser may stop it at any time. */
const HIDDEN_TURN = 500;
/** How long its transaction can do nothing, when another tab waits and when none does. */
const HIDDEN_WAIT = 5_000;
const HIDDEN_LIMIT = 30_000;

/** How long a call waits for its turn. */
const WAIT = 25_000;
/**
 * And one that the page waits for. Tabs can share a thread, mostly in Firefox: then the other one cannot
 * end its transaction while this page waits for it.
 */
const PAGE_WAIT = 3_000;

let tabs: BroadcastChannel | undefined;
let isHidden = false;
/**
 * Safari's workers cannot open a file or wait for a lock while their page waits for them, which it can
 * do only with the headers for that.
 */
let waitsForPage = false;
/** Whether the page has called a function that ends in `Sync`. */
let isSync = false;
/** Whether it has called one now. */
let isPageWaiting = false;
let isAsking = false;
let isWanted = false;
let isBusy = false;
let lastCall = 0;
let timer: ReturnType<typeof setTimeout> | undefined;

/** Waits for this tab's turn to use the files. */
async function hold(): Promise<void> {
	if (!pool.isHeld) {
		if (!tabs && typeof BroadcastChannel !== "undefined") {
			tabs = new BroadcastChannel("sveltynx-sqlite");
			tabs.onmessage = ({ data }: MessageEvent<News>) => {
				if (data === "wanted") {
					isWanted = true;
					yieldTurn();
				} else hearOthers(data);
			};
		}
		isWanted = false;
		await pool.hold(isPageWaiting ? PAGE_WAIT : WAIT, () =>
			tabs?.postMessage("wanted" satisfies News),
		);
		scope.postMessage({ hasFiles: true });
		// Another may have asked the tab before this one.
		pool.isWanted().then(
			(wanted) => {
				if (!wanted) return;
				isWanted = true;
				yieldTurn();
			},
			() => {},
		);
	}
}

/** Lets another tab have the files, if it wants them and SQLite is between two transactions. */
function yieldTurn(): void {
	if ((!isWanted && !isHidden) || !pool.isHeld || isBusy) return;
	clearTimeout(timer);
	const now = performance.now();
	const later = (end: number) => {
		timer = setTimeout(yieldTurn, Math.max(1, end - now));
	};
	const end = isWanted ? pool.since + Math.max(TURN, pool.cost * 4) : lastCall + HIDDEN_TURN;
	if (now < end) {
		later(end);
		return;
	}
	for (const database of databases.values()) readAhead(database);
	if (pool.isLocked) {
		if (!isHidden) return;
		// A page that the browser stops would keep the others waiting for ever.
		const limit = lastCall + (isWanted ? HIDDEN_WAIT : HIDDEN_LIMIT);
		if (now < limit) {
			later(limit);
			return;
		}
		for (const database of databases.values()) undo(database);
		if (pool.isLocked) return;
	}
	if (waitsForPage && !isHidden) {
		// The page has to know before, or it would wait for an answer that cannot come.
		if (!isAsking) scope.postMessage({ mayEnd: true });
		isAsking = true;
		return;
	}
	endTurn();
}

function endTurn(): void {
	pool.release();
	scope.postMessage({ hasFiles: false });
}

/** The page knows that the turn ends, or it is not to end yet. */
function hearPage(isEnding: boolean): void {
	isAsking = false;
	if (!isEnding) {
		yieldTurn();
		return;
	}
	if (isBusy || !pool.isHeld || pool.isLocked) {
		scope.postMessage({ hasFiles: pool.isHeld });
		return;
	}
	endTurn();
}

/** Has the next turn before a call needs it, for the functions that cannot wait for it. */
function takeTurn(): void {
	if (pool.isHeld || ![...databases.values()].some(({ isFile }) => isFile)) return;
	last = last.then(async () => {
		isBusy = true;
		await hold().then(
			() => pool.makeRoom(),
			() => {},
		);
		isBusy = false;
		lastCall = performance.now();
		yieldTurn();
	});
	last.catch(() => {});
}

/**
 * A query that the page reads row by row keeps the database locked. This reads the rest, so that the
 * others can go on, and the page gets the same rows as without them.
 */
function readAhead(database: Database): void {
	const { capi } = sqlite;
	if (!database.isFile || !capi.sqlite3_get_autocommit(database.handle)) return;
	for (const statement of database.statements.values()) {
		if (!statement.handle || !capi.sqlite3_stmt_busy(statement.handle)) continue;
		statement.ahead ??= { rows: [], isOver: false, error: undefined };
		const { ahead } = statement;
		try {
			const shape = shapeOf(statement.handle, statement.objects);
			for (let count = 0; count < READ_AHEAD && !ahead.isOver; count++) {
				if (step(database, statement.handle)) ahead.rows.push(rowOf(statement.handle, shape));
				else ahead.isOver = true;
			}
		} catch (error) {
			ahead.error = error;
			ahead.isOver = true;
			capi.sqlite3_reset(statement.handle);
		}
	}
	tell(database);
}

function undo(database: Database): void {
	const { capi } = sqlite;
	if (!database.isFile || capi.sqlite3_get_autocommit(database.handle)) return;
	const why =
		"The transaction was undone, because the page was in the background and other tabs need the database";
	for (const statement of database.statements.values()) {
		if (!statement.handle || !capi.sqlite3_stmt_busy(statement.handle)) continue;
		capi.sqlite3_reset(statement.handle);
		statement.undone = why;
	}
	capi.sqlite3_exec(database.handle, "ROLLBACK", 0, 0, 0);
	database.undone = why;
	tell(database);
}

const BEGINS = /^\s*(BEGIN|SAVEPOINT)\b/i;
const ENDS = /^\s*(ROLLBACK|COMMIT|END)\b(?![^;]*\bTO\b)/i;
/** What needs no file: the transaction begins with the first query in it. */
const NEEDS_NO_FILE = /^\s*(BEGIN(\s+DEFERRED)?|ROLLBACK|COMMIT|END)(\s+TRANSACTION)?\s*;?\s*$/i;

/** What comes after in a transaction that was undone must not run on its own. */
function checkUndone(database: Database, sql: string): void {
	const { undone } = database;
	if (undone === undefined) return;
	if (BEGINS.test(sql)) database.undone = undefined;
	else {
		if (ENDS.test(sql)) database.undone = undefined;
		throw new NativeError("ERR_INTERNAL_SQLITE_ERROR", `Error code 4: ${undone}`);
	}
}

/** Tells the page what changed, and the other tabs when it is committed. */
function tell(database: Database): void {
	const isInTransaction = !sqlite.capi.sqlite3_get_autocommit(database.handle);
	if (database.isFile && database.isInTransaction !== isInTransaction) {
		database.isInTransaction = isInTransaction;
		scope.postMessage({ isInTransaction, database: database.id });
	}
	if (!database.changes.isEmpty) {
		scope.postMessage({ changes: database.changes.take().changes });
	}
	if (database.committed.isEmpty || isInTransaction) return;
	const news = database.committed.take();
	if (database.isFile) tabs?.postMessage(news satisfies News);
}

function hearOthers({ changes, files }: Exclude<News, "wanted">): void {
	const hears = [...databases.values()].some((database) => database.isFile && database.hears);
	if (hears && files.some((file) => pool.isOpen(file))) scope.postMessage({ changes });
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

function take<Item>(map: Map<number, Item>, id: unknown): Item {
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
		// Two connections of one page would wait for each other for ever.
		if ([...databases.values()].some((database) => database.path === path)) {
			throw new NativeError(
				"ERR_OPEN_DATABASE",
				`Could not open database ${path}. In a browser it can have one connection, and it is open with other options`,
			);
		}
		await prepare("open", [path]);
		vfs = VFS;
	}
	const database: Database = {
		id: nextId++,
		handle: 0,
		// One made from bytes is its own, and no other `:memory:`.
		path: data ? "" : path,
		isFile: vfs !== null,
		options: key,
		finalize: options.finalizeUnusedStatementsBeforeClosing ?? true,
		users: 1,
		statements: new Map(),
		sessions: new Map(),
		nextId: 1,
		hears: !!options.enableChangeListener,
		changes: new Changes(),
		committed: new Changes(),
		isInTransaction: false,
		undone: undefined,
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
		const file = capi.sqlite3_db_filename(database.handle, name) ?? "";
		const change = [table, Number(row), types[action]];
		database.changes.add(name, file, change);
		database.committed.add(name, file, change);
	};
	capi.sqlite3_update_hook(database.handle, hear, 0);
	const forget = () => {
		database.committed.clear();
		return 0;
	};
	capi.sqlite3_rollback_hook(database.handle, forget, 0);
}

function close(database: Database): void {
	const { capi } = sqlite;
	if (database.users > 1) {
		database.users--;
		return;
	}
	if (database.finalize) {
		for (const statement of database.statements.values()) capi.sqlite3_finalize(statement.handle);
		database.statements.clear();
	}
	for (const session of database.sessions.values()) capi.sqlite3session_delete(session);
	database.sessions.clear();
	// `close_v2`, which is all this build has, never says that statements are open.
	if ([...database.statements.values()].some(({ handle }) => handle)) {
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
	await hold();
	if (!(await pool.delete(path))) {
		throw new NativeError("ERR_DATABASE_NOT_FOUND", `Database '${path}' not found`);
	}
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

interface Shape {
	/** As JSON. */
	names: string[];
	/** The columns that a row has. Of two with one name, an object has the last. */
	shown: number[];
	objects: boolean;
}

function shapeOf(statement: number, objects: boolean): Shape {
	const { capi } = sqlite;
	const count = statement ? capi.sqlite3_column_count(statement) : 0;
	const names = Array.from({ length: count }, (_, at) =>
		JSON.stringify(capi.sqlite3_column_name(statement, at)),
	);
	const shown = names
		.map((_, at) => at)
		.filter((at) => !objects || names.lastIndexOf(names[at] as string) === at);
	return { names, shown, objects };
}

/** Goes to the next row. It gives whether there is one. */
function step(database: Database, statement: number): boolean {
	const { capi } = sqlite;
	const code: number = statement ? capi.sqlite3_step(statement) : capi.SQLITE_MISUSE;
	if (code === capi.SQLITE_ROW) return true;
	if (code === capi.SQLITE_DONE) return false;
	const error = failure(database, code);
	if ((code & 0xff) === capi.SQLITE_BUSY) capi.sqlite3_reset(statement);
	throw error;
}

function rowOf(statement: number, { names, shown, objects }: Shape): Row {
	const { capi } = sqlite;
	const values: string[] = [];
	const blobs: (string | number)[] = [];
	for (const at of shown) {
		const value = column(statement, at);
		values.push(objects ? `${names[at]}:${value}` : value);
		if (capi.sqlite3_column_type(statement, at) === capi.SQLITE_BLOB) {
			blobs.push(objects ? (names[at] as string) : at);
		}
	}
	return { text: objects ? `{${values}}` : `[${values}]`, blobs };
}

/** The same JSON as `sq_fetch` of `sveltynx_sqlite.c`. */
function fetch(
	database: Database,
	statement: number,
	limit: number,
	objects: boolean,
	ahead?: Ahead,
): string {
	const { capi } = sqlite;
	const rows: string[] = [];
	const blobs: (string | number)[] = [];
	const add = ({ text, blobs: columns }: Row) => {
		for (const column of columns) blobs.push(rows.length, column);
		rows.push(text);
	};
	// An empty statement fails here, before its shape is of interest.
	let isOver = limit === 0;
	if (ahead && !isOver) {
		const ready = ahead.rows.splice(0, limit < 0 ? ahead.rows.length : limit);
		for (const row of ready) add(row);
		isOver = ahead.isOver || rows.length === limit;
		if (ahead.error && rows.length !== limit) {
			const { error } = ahead;
			ahead.error = undefined;
			throw error;
		}
	}
	let shape: Shape | undefined;
	while (!isOver && step(database, statement)) {
		// A step may compile the statement again, so not before the first.
		shape ??= shapeOf(statement, objects);
		add(rowOf(statement, shape));
		isOver = rows.length === limit;
	}
	const { names } = shape ?? shapeOf(statement, objects);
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
		checkUndone(database, sql);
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
		const handle = compile(database, sql);
		const statement = { handle, objects: false, ahead: undefined, undone: undefined };
		database.statements.set(database.nextId, statement);
		return database.nextId++;
	},
	fetch(database, id: number, params: unknown, limit: number, objects: boolean) {
		const statement = take(database.statements, id);
		const { handle } = statement;
		if (params && handle) {
			checkUndone(database, database.undone ? sqlite.capi.sqlite3_sql(handle) : "");
			rewind(statement);
			sqlite.capi.sqlite3_reset(handle);
			sqlite.capi.sqlite3_clear_bindings(handle);
			bind(database, handle, params);
		} else if (statement.undone && limit !== 0) {
			// SQLite would start it again.
			throw new NativeError("ERR_INTERNAL_SQLITE_ERROR", `Error code 4: ${statement.undone}`);
		}
		if (limit !== 0) statement.objects = objects;
		return fetch(database, handle, limit, objects, statement.ahead);
	},
	query(database, sql: string, params: unknown, limit: number) {
		checkUndone(database, sql);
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
		rewind(statement);
		if (statement.handle) check(database, sqlite.capi.sqlite3_reset(statement.handle));
	},
	finalize(database, id: number) {
		const statement = take(database.statements, id);
		database.statements.delete(id);
		check(database, sqlite.capi.sqlite3_finalize(statement.handle));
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

function rewind(statement: Statement): void {
	statement.ahead = undefined;
	statement.undone = undefined;
}

const invert = (database: Database, changeset: Uint8Array) =>
	withBytes(changeset, (at) =>
		bytes(database, (length, to) =>
			sqlite.capi.sqlite3changeset_invert(changeset.length, at, length, to),
		),
	);

/**
 * Waits for this tab's turn if the call needs it, with room for the files that it may make. Nearly each
 * call has both already, and gets no promise, as those take time too.
 */
function prepare(method: string, args: unknown[]): Promise<void> | undefined {
	if (!usesFiles(method, args, isFile)) return;
	const sql = method === "exec" || method === "query" ? (args[1] as string) : "";
	// A database has a journal, and a change of several has one more. The next to open may be new. In
	// Safari a function that ends in `Sync` cannot make files, so the others leave some for it.
	const spare = !isPageWaiting && (method === "open" || waitsForPage) ? 3 : 0;
	const count = pool.databases + 1 + spare + (/\battach\b/i.test(sql) ? 4 : 0);
	// Looking at the size of each file takes too long for each call.
	const makesRoom =
		waitsForPage && !isPageWaiting && !(pool.isHeld && performance.now() - pool.roomAt < 100);
	if (pool.isHeld && pool.hasFree(count) && !makesRoom) return;
	if (!pool.isHeld && NEEDS_NO_FILE.test(sql)) return;
	return (async () => {
		await hold();
		await pool.reserve(count);
		if (makesRoom) pool.makeRoom();
	})();
}

const isFile = (id: unknown) => !!databases.get(id as number)?.isFile;

async function run(method: string, args: unknown[]): Promise<unknown> {
	if (method === "open") return open(...(args as Parameters<typeof open>));
	if (method === "delete") return remove(args[0] as string);
	const body = methods[method];
	if (!body) throw new NativeError("ERR_METHOD_MISSING", `SQLite has no "${method}"`);
	const database = find(args[0]);
	const ready = prepare(method, args);
	if (ready) await ready;
	try {
		return body(database, ...(args.slice(1) as never[]));
	} finally {
		if (databases.has(database.id)) tell(database);
	}
}

async function answer({ id, method, args, buffer }: Call): Promise<void> {
	// The page was told that it did not run.
	if (buffer && isGivenUp(buffer)) return;
	let result: Answer;
	isBusy = true;
	isPageWaiting = !!buffer;
	isSync ||= isPageWaiting;
	try {
		result = { value: await run(method, args) };
		// In Safari it would wait for the page, and the page for this.
		const claimed = pool.claim();
		if (claimed && !buffer) await claimed;
	} catch (error) {
		const { code = "ERR_UNEXPECTED", message = String(error) } = error as Partial<NativeError>;
		result = { error: { code, message } };
	}
	isBusy = false;
	lastCall = performance.now();
	if (buffer) send(buffer, result);
	else scope.postMessage({ id, ...result });
	yieldTurn();
}

/** Opens again what the page had when the browser stopped it, by the same numbers. */
async function restore(all: Opened[]): Promise<void> {
	const stopped = "The browser stopped this page in the middle of it";
	for (const { id, path, options, users, settings, statements, isInTransaction } of all) {
		nextId = id;
		const database = find(await open(path, options, null));
		database.users = users;
		for (const sql of settings.values()) {
			sqlite.capi.sqlite3_exec(database.handle, sql, 0, 0, 0);
		}
		for (const [statement, sql] of statements) {
			const restored = { handle: 0, objects: false, ahead: undefined, undone: stopped };
			database.statements.set(statement, restored);
			try {
				restored.handle = compile(database, sql);
			} catch {
				// Its table is gone, so it fails when it runs.
			}
			database.nextId = Math.max(database.nextId, statement + 1);
		}
		if (isInTransaction) database.undone = `The transaction was undone. ${stopped}`;
		// The page hears it if the transaction ends.
		database.isInTransaction = isInTransaction;
	}
	// What was not opened again must not get the number of another.
	nextId = Math.max(nextId, ...all.map(({ id }) => id)) + 1000;
	await pool.claim();
}

async function load(start: Start): Promise<void> {
	const { databases: old } = start;
	const { wasmURL } = start.options;
	waitsForPage = start.waitsForPage && !!globalThis.crossOriginIsolated;
	// It takes the options of Emscripten, and its types do not say so.
	const init = sqlite3InitModule as (options: object) => Promise<SQLite>;
	sqlite = await init(wasmURL ? { locateFile: () => wasmURL } : {});
	pool = new Pool(sqlite);
	if (old.length) {
		isBusy = true;
		// One that is not there any more is closed, and its calls say so.
		await restore(old).catch((error) => console.error("@sveltynx/sqlite:", error));
		isBusy = false;
		lastCall = performance.now();
	}
	scope.postMessage({ ready: true });
	yieldTurn();
}

/** The calls wait for each other, as opening a file takes more than one turn. */
let last: Promise<void>;
scope.onmessage = ({ data }) => {
	last = load(data);
	scope.onmessage = ({ data: call }: MessageEvent<Call | PageNews>) => {
		if ("isHidden" in call) {
			isHidden = call.isHidden;
			if (!pool) return;
			yieldTurn();
			// It gave its turn away without being asked.
			if (waitsForPage && isSync && !isHidden) takeTurn();
			return;
		}
		if ("isWaiting" in call) {
			if (pool) takeTurn();
			return;
		}
		if ("isEnding" in call) {
			hearPage(call.isEnding);
			return;
		}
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
