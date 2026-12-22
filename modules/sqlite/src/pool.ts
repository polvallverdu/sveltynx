/// <reference lib="dom" />
/// <reference lib="dom.asynciterable" />
/// <reference lib="esnext.disposable" />
/**
 * Where SQLite keeps its files in a browser, for several tabs.
 *
 * A browser lets one worker at a time have a file open, and SQLite reads and writes without waiting.
 * So a tab opens all the files before SQLite needs them, and closes them when another tab wants them.
 * A Web Lock says whose turn it is. The browser takes it and the files from a tab that closes or
 * crashes, and what SQLite had not finished there the next tab undoes, from the journal.
 *
 * The files are those of SQLite's own `opfs-sahpool`, which the first versions used: each has a
 * meaningless name, and begins with a block that says which file of SQLite it is. SQLite's own code
 * for them cannot let go while a database is open: https://sqlite.org/wasm/doc/trunk/persistence.md
 */
import type sqlite3InitModule from "@sqlite.org/sqlite-wasm";
import { NativeError } from "sveltynx/module";

type SQLite = Awaited<ReturnType<typeof sqlite3InitModule>>;

/** A file that is open, or something in memory that acts as one. */
interface Bytes {
	read(to: Uint8Array, options: { at: number }): number;
	write(from: Uint8Array, options: { at: number }): number;
	truncate(size: number): void;
	getSize(): number;
	flush(): void;
	close(): void;
}

/** Its types for pages leave out what only workers have. */
const openBytes = (handle: FileSystemFileHandle) =>
	(handle as unknown as { createSyncAccessHandle(): Promise<Bytes> }).createSyncAccessHandle();

/** What SQLite gets back. */
type Code = ReturnType<InstanceType<SQLite["capi"]["sqlite3_io_methods"]>["xSync"]>;

/** A file as one connection of SQLite has it. */
interface OpenFile {
	/** Without one it is temporary, and in memory. */
	path: string | undefined;
	memory: Bytes | undefined;
	isDatabase: boolean;
	/** From `SQLITE_LOCK_NONE`, 0, to `SQLITE_LOCK_EXCLUSIVE`, 4. */
	lock: number;
}

const FOLDERS = [".sveltynx-sqlite", ".opaque"];
const NAME = "sveltynx-sqlite";
export const VFS = "sveltynx";

const BLOCK = 4096;
const PATH_SIZE = 512;
const FLAGS_AT = PATH_SIZE;
const DIGEST_AT = PATH_SIZE + 4;
const HEADER_SIZE = DIGEST_AT + 8;

const RESERVED = 2;
const ROOM = 8 << 20;

/** A tab that crashed loses its turn a moment before its files. */
const FILES = 5_000;
/** What a browser says of a file that is open elsewhere. The second is Safari's. */
const HELD = ["NoModificationAllowedError", "InvalidStateError"];

const sleep = (time: number) => new Promise((resolve) => setTimeout(resolve, time));
const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Runs `open`, and again while another tab has the file. */
async function whenFree<Result>(open: () => Promise<Result>, end: number): Promise<Result> {
	for (;;) {
		try {
			return await open();
		} catch (error) {
			if (!HELD.includes((error as Error).name)) throw error;
			if (performance.now() > end) {
				throw new NativeError(
					"ERR_OPEN_DATABASE",
					"Another tab has the files of SQLite and does not share them. It may show an older version of this website: close it or load it again",
				);
			}
			await sleep(10);
		}
	}
}

/** Holds a Web Lock until the function that it gives is called. `null` is that others have it. */
function lock(name: string, options: LockOptions): Promise<(() => void) | null> {
	return new Promise((resolve, reject) => {
		navigator.locks
			.request(name, options, (own) => {
				if (own) return new Promise<void>((free) => resolve(free));
				resolve(null);
			})
			.catch(reject);
	});
}

function memoryFile(): Bytes {
	let data = new Uint8Array(BLOCK);
	let size = 0;
	return {
		read(to, { at }) {
			const part = data.subarray(at, Math.max(at, Math.min(size, at + to.length)));
			to.set(part);
			return part.length;
		},
		write(from, { at }) {
			const end = at + from.length;
			if (end > data.length) {
				const larger = new Uint8Array(Math.max(end, data.length * 2));
				larger.set(data);
				data = larger;
			}
			data.set(from, at);
			size = Math.max(size, end);
			return from.length;
		},
		truncate(to) {
			if (to < size) data.fill(0, to, size);
			size = Math.min(size, to);
		},
		getSize: () => size,
		flush() {},
		close() {},
	};
}

/** As `opfs-sahpool` has the names, but with those that would lose what follows a `?` or a `#`. */
const normal = (path: string) =>
	new URL(path.replace(/[?#]/g, encodeURIComponent), "file://localhost/").pathname;

function digest(header: Uint8Array): [number, number] {
	let first = 0xdeadbeef;
	let second = 0x41c6ce57;
	for (const value of header) {
		first = Math.imul(first ^ value, 0x9e3779b1);
		second = Math.imul(second ^ value, 104729);
	}
	return [first >>> 0, second >>> 0];
}

export class Pool {
	/** Those with a name of SQLite's, by it, and those that are free. They are empty between turns. */
	private readonly files = new Map<string, Bytes>();
	private readonly free = new Set<Bytes>();
	/** By the address that SQLite has for each. */
	private readonly open = new Map<number, OpenFile>();
	/** What `makeRoom` got for each. */
	private readonly rooms = new WeakMap<Bytes, number>();
	private folder: FileSystemDirectoryHandle | undefined;
	private endTurn: (() => void) | undefined;
	/** The locks that tell other tabs which databases are open here. */
	private readonly claims = new Map<string, () => void>();
	private isClaimed = true;

	/** Whether it is this tab's turn. */
	isHeld = false;
	/** When the turn began. */
	since = 0;
	/** How many databases are open, with those that another has attached. */
	databases = 0;
	/** When `makeRoom` last looked. */
	roomAt = 0;
	/** How long it took to open the files, in milliseconds. */
	cost = 0;

	constructor(private readonly sqlite: SQLite) {
		this.install();
	}

	/** Waits for this tab's turn, `limit` milliseconds at most. `ask` runs when another tab has it. */
	async hold(limit: number, ask: () => void): Promise<void> {
		if (!globalThis.navigator?.locks || !navigator.storage?.getDirectory) {
			throw new NativeError(
				"ERR_OPEN_DATABASE",
				"This browser does not give SQLite a place for files",
			);
		}
		let end = await lock(NAME, { ifAvailable: true });
		if (!end) {
			// It repeats, as the tab whose turn it is may change while this one waits.
			const again = setInterval(ask, 500);
			try {
				const turn = lock(NAME, { signal: AbortSignal.timeout(limit) });
				ask();
				end = await turn;
			} catch (error) {
				if (!["TimeoutError", "AbortError"].includes((error as Error).name)) throw error;
				throw new NativeError(
					"ERR_INTERNAL_SQLITE_ERROR",
					`Error code 5: database is locked. Another tab has been using SQLite for ${limit / 1000} seconds, in one transaction or query`,
				);
			} finally {
				clearInterval(again);
			}
		}
		this.endTurn = end ?? undefined;
		const start = performance.now();
		try {
			await this.openFiles();
		} catch (error) {
			this.release();
			if (error instanceof NativeError) throw error;
			throw new NativeError(
				"ERR_OPEN_DATABASE",
				`The browser does not give SQLite a place for files. ${messageOf(error)}`,
			);
		}
		this.isHeld = true;
		this.since = performance.now();
		this.cost = this.since - start;
	}

	/** Whether other tabs wait for their turn. */
	async isWanted(): Promise<boolean> {
		const { pending = [] } = await navigator.locks.query();
		return pending.some(({ name }) => name === NAME);
	}

	/** Whether SQLite is in a transaction, or in the middle of a query. The turn must not end then. */
	get isLocked(): boolean {
		for (const file of this.open.values()) if (file.lock) return true;
		return false;
	}

	/** Ends this tab's turn. */
	release(): void {
		for (const file of [...this.files.values(), ...this.free]) file.close();
		this.files.clear();
		this.free.clear();
		this.isHeld = false;
		this.endTurn?.();
		this.endTurn = undefined;
	}

	/** Has at least `count` files free, as SQLite cannot wait for one. */
	async reserve(count: number): Promise<void> {
		while (this.free.size < count) {
			const name = crypto.randomUUID();
			const handle = await this.folder?.getFileHandle(name, { create: true });
			if (!handle) throw new Error("There is no folder");
			this.name(await openBytes(handle), "", 0);
		}
	}

	/**
	 * Lets the files grow by some megabytes without asking the page. Safari's workers ask it for space,
	 * and do not give back what a file had when it gets smaller.
	 */
	makeRoom(): void {
		this.roomAt = performance.now();
		for (const file of [...this.files.values(), ...this.free]) {
			const size = file.getSize();
			if ((this.rooms.get(file) ?? 0) > size + ROOM / 2) continue;
			file.truncate(size + ROOM);
			file.truncate(size);
			this.rooms.set(file, size + ROOM);
		}
	}

	hasFree(count: number): boolean {
		return this.free.size >= count;
	}

	/** Whether a connection of this tab has the database open. */
	isOpen(path: string): boolean {
		return [...this.open.values()].some((file) => file.path === normal(path));
	}

	/** Tells the other tabs which databases are open here, so that they do not delete them. */
	claim(): Promise<void> | undefined {
		if (this.isClaimed) return;
		this.isClaimed = true;
		return this.changeClaims();
	}

	private async changeClaims(): Promise<void> {
		const paths = new Set<string>();
		for (const { path, isDatabase } of this.open.values()) if (path && isDatabase) paths.add(path);
		for (const [path, end] of this.claims) {
			if (paths.has(path)) continue;
			end();
			this.claims.delete(path);
		}
		for (const path of paths) {
			if (this.claims.has(path)) continue;
			const end = await lock(`${NAME}:${path}`, { mode: "shared" });
			if (end) this.claims.set(path, end);
		}
	}

	/** Deletes a database with what belongs to it. It gives whether there was one. */
	async delete(database: string): Promise<boolean> {
		const path = normal(database);
		const end = await lock(`${NAME}:${path}`, { ifAvailable: true });
		if (!end) {
			throw new NativeError(
				"ERR_DELETE_DATABASE",
				`Unable to delete database '${database}' that is open in another tab. Close it there prior to deletion.`,
			);
		}
		try {
			const wasThere = this.unlink(path);
			for (const ending of ["-journal", "-wal", "-shm"]) this.unlink(path + ending);
			return wasThere;
		} finally {
			end();
		}
	}

	private async openFiles(): Promise<void> {
		const end = performance.now() + FILES;
		const openAll = async () => {
			this.folder ??= await this.findFolder();
			const handles: FileSystemFileHandle[] = [];
			for await (const entry of this.folder.values()) {
				if (entry.kind === "file") handles.push(entry as FileSystemFileHandle);
			}
			const opened = await Promise.allSettled(
				handles.map(async (handle) => {
					const file = await whenFree(() => openBytes(handle), end);
					// At once, so that `release` closes it if another fails.
					this.free.add(file);
					this.read(file);
				}),
			);
			const failed = opened.find(({ status }) => status === "rejected");
			if (failed) throw (failed as PromiseRejectedResult).reason;
		};
		try {
			await openAll();
		} catch (error) {
			if ((error as Error).name !== "NotFoundError") throw error;
			// The user deleted what the website keeps.
			for (const file of [...this.files.values(), ...this.free]) file.close();
			this.files.clear();
			this.free.clear();
			this.folder = undefined;
			await openAll();
		}
	}

	private async findFolder(): Promise<FileSystemDirectoryHandle> {
		let folder = await navigator.storage.getDirectory();
		for (const name of FOLDERS) folder = await folder.getDirectoryHandle(name, { create: true });
		return folder;
	}

	/** Finds out which file of SQLite this is, with the rules of `opfs-sahpool`. */
	private read(file: Bytes): void {
		const { capi } = this.sqlite;
		const header = new Uint8Array(HEADER_SIZE);
		file.read(header, { at: 0 });
		const flags = new DataView(header.buffer).getUint32(FLAGS_AT);
		const length = header.subarray(0, PATH_SIZE).indexOf(0);
		const path = new TextDecoder().decode(header.subarray(0, Math.max(length, 0)));
		const isTemporary =
			!!(flags & capi.SQLITE_OPEN_DELETEONCLOSE) || !(flags & this.persistentTypes);
		if (path && !(flags & capi.SQLITE_OPEN_DELETEONCLOSE) && file.getSize() > BLOCK) {
			this.files.set(path, file);
			this.free.delete(file);
			return;
		}
		const [first, second] =
			flags & capi.SQLITE_OPEN_MEMORY ? digest(header.subarray(0, DIGEST_AT)) : [0, 0];
		const written = new Uint32Array(header.slice(DIGEST_AT).buffer);
		if (!path || isTemporary || written[0] !== first || written[1] !== second) {
			// Free. One that is new, or was being deleted when its tab crashed, is made so.
			if (path || file.getSize() !== BLOCK) this.name(file, "", 0);
			return;
		}
		this.files.set(path, file);
		this.free.delete(file);
	}

	/** Makes `file` the one that SQLite knows as `path`, or free when that is empty. */
	private name(file: Bytes, path: string, flags: number): void {
		const { capi } = this.sqlite;
		const header = new Uint8Array(HEADER_SIZE);
		const { read, written } = new TextEncoder().encodeInto(path, header.subarray(0, PATH_SIZE - 1));
		if (read < path.length || written > PATH_SIZE - 2) {
			throw new Error(`The path is too long: ${path}`);
		}
		const all = path ? flags | capi.SQLITE_OPEN_MEMORY : 0;
		new DataView(header.buffer).setUint32(FLAGS_AT, all);
		if (path) {
			header.set(
				new Uint8Array(new Uint32Array(digest(header.subarray(0, DIGEST_AT))).buffer),
				DIGEST_AT,
			);
		}
		file.write(header, { at: 0 });
		if (path) {
			file.flush();
			this.files.set(path, file);
			this.free.delete(file);
			return;
		}
		file.truncate(BLOCK);
		file.flush();
		this.free.add(file);
	}

	private unlink(path: string): boolean {
		const file = this.files.get(path);
		if (!file) return false;
		this.name(file, "", 0);
		this.files.delete(path);
		return true;
	}

	private get persistentTypes(): number {
		const { capi } = this.sqlite;
		return (
			capi.SQLITE_OPEN_MAIN_DB |
			capi.SQLITE_OPEN_MAIN_JOURNAL |
			capi.SQLITE_OPEN_SUPER_JOURNAL |
			capi.SQLITE_OPEN_WAL
		);
	}

	private bytes(address: number): { file: Bytes; start: number } {
		const open = this.open.get(address);
		if (open?.memory) return { file: open.memory, start: 0 };
		const file = open?.path && this.files.get(open.path);
		if (!file) throw new Error("The file is not there, or it is not this tab's turn");
		return { file, start: BLOCK };
	}

	/** Gives SQLite the functions that it reads and writes with. */
	private install(): void {
		const { capi, wasm, vfs } = this.sqlite;
		const attempt = (code: number, body: () => number): Code => {
			try {
				return body() as Code;
			} catch (error) {
				console.error("@sveltynx/sqlite:", error);
				return code as Code;
			}
		};
		const part = (at: number, length: number) =>
			wasm.heap8u().subarray(Number(at), Number(at) + length) as Uint8Array;
		/** The most that another connection of this tab has. Those of other tabs wait for their turn. */
		const others = (address: number, path: string | undefined) => {
			let most = 0;
			for (const [other, file] of this.open) {
				if (other !== address && path && file.path === path) most = Math.max(most, file.lock);
			}
			return most;
		};

		const io = new capi.sqlite3_io_methods();
		// Without shared memory there is no WAL, unless a connection has the file for itself.
		(io as unknown as { $iVersion: number }).$iVersion = 1;
		vfs.installVfs({
			io: {
				struct: io,
				methods: {
					xClose: (address) =>
						attempt(capi.SQLITE_IOERR, () => {
							const file = this.open.get(address);
							this.open.delete(address);
							if (file?.isDatabase) {
								this.isClaimed = false;
								this.databases--;
							}
							if (file?.path) this.files.get(file.path)?.flush();
							return 0;
						}),
					xRead: (address, to, length, at) =>
						attempt(capi.SQLITE_IOERR_READ, () => {
							const { file, start } = this.bytes(address);
							const memory = part(to, length);
							const read = file.read(memory, { at: start + Number(at) });
							if (read >= length) return 0;
							memory.fill(0, read);
							return capi.SQLITE_IOERR_SHORT_READ;
						}),
					xWrite: (address, from, length, at) =>
						attempt(capi.SQLITE_IOERR_WRITE, () => {
							const { file, start } = this.bytes(address);
							const written = file.write(part(from, length), { at: start + Number(at) });
							return written === length ? 0 : capi.SQLITE_FULL;
						}),
					xTruncate: (address, size) =>
						attempt(capi.SQLITE_IOERR_TRUNCATE, () => {
							const { file, start } = this.bytes(address);
							file.truncate(start + Number(size));
							return 0;
						}),
					xSync: (address) =>
						attempt(capi.SQLITE_IOERR_FSYNC, () => {
							this.bytes(address).file.flush();
							return 0;
						}),
					xFileSize: (address, to) =>
						attempt(capi.SQLITE_IOERR_FSTAT, () => {
							const { file, start } = this.bytes(address);
							wasm.poke64(to, BigInt(Math.max(0, file.getSize() - start)));
							return 0;
						}),
					xLock: (address, level) => {
						const file = this.open.get(address);
						if (!file) return capi.SQLITE_IOERR_LOCK;
						if (file.lock >= level) return 0;
						const most = others(address, file.path);
						// Many can read next to one that is going to write.
						if (level < RESERVED ? most > RESERVED : most >= (level > RESERVED ? 1 : RESERVED)) {
							return capi.SQLITE_BUSY;
						}
						file.lock = level;
						return 0;
					},
					xUnlock: (address, level) => {
						const file = this.open.get(address);
						if (file) file.lock = Math.min(file.lock, level);
						return 0;
					},
					xCheckReservedLock: (address, to) => {
						const file = this.open.get(address);
						const most = Math.max(file?.lock ?? 0, others(address, file?.path));
						// `0` for a journal that a tab left in a crash, which SQLite then undoes.
						wasm.poke32(to, most >= RESERVED ? 1 : 0);
						return 0;
					},
					xFileControl: () => capi.SQLITE_NOTFOUND,
					xSectorSize: () => BLOCK as Code,
					xDeviceCharacteristics: () => 0,
				},
			},
		});

		const own = new capi.sqlite3_vfs();
		const usual = new capi.sqlite3_vfs(capi.sqlite3_vfs_find(null as never) as never);
		const { sizeof } = (capi.sqlite3_file as unknown as { structInfo: { sizeof: number } })
			.structInfo;
		own.$iVersion = 2;
		own.$szOsFile = sizeof;
		own.$mxPathname = PATH_SIZE;
		const names = { from: usual, to: own } as unknown as Record<
			"from" | "to",
			{ $xRandomness: number }
		>;
		names.to.$xRandomness = names.from.$xRandomness;
		usual.dispose();
		const text = (address: number) => normal(wasm.cstrToJs(address) ?? "");
		vfs.installVfs({
			vfs: {
				struct: own,
				name: VFS,
				methods: {
					xOpen: (_, name, address, flags, to) =>
						attempt(capi.SQLITE_CANTOPEN, () => {
							const isTemporary =
								!name ||
								!wasm.peek8(name) ||
								!!(flags & capi.SQLITE_OPEN_DELETEONCLOSE) ||
								!(flags & this.persistentTypes);
							const path = isTemporary ? undefined : text(name);
							if (path) {
								const isThere = this.files.has(path);
								const makes = flags & capi.SQLITE_OPEN_CREATE;
								if (isThere ? makes && flags & capi.SQLITE_OPEN_EXCLUSIVE : !makes) {
									return capi.SQLITE_CANTOPEN;
								}
								if (!isThere) {
									const [file] = this.free;
									if (!file) throw new Error(`There is no file left for ${path}`);
									this.name(file, path, flags);
								}
							}
							const isDatabase = !!(flags & capi.SQLITE_OPEN_MAIN_DB);
							if (isDatabase) {
								this.isClaimed = false;
								this.databases++;
							}
							const memory = path ? undefined : memoryFile();
							this.open.set(address, { path, memory, isDatabase, lock: 0 });
							const file = new capi.sqlite3_file(address);
							file.$pMethods = io.pointer as number;
							file.dispose();
							if (to) wasm.poke32(to, flags);
							return 0;
						}),
					xDelete: (_, name) =>
						attempt(capi.SQLITE_IOERR_DELETE, () => {
							this.unlink(text(name));
							return 0;
						}),
					xAccess: (_, name, __, to) => {
						const file = this.files.get(text(name));
						wasm.poke32(to, file ? 1 : 0);
						return 0;
					},
					xFullPathname: (_, name, size, to) =>
						wasm.cstrncpy(to, name, size) < size ? 0 : capi.SQLITE_CANTOPEN,
					// Another connection of this tab cannot go on while this one sleeps.
					xSleep: () => 0,
					xCurrentTime: (_, to) => {
						wasm.poke(to, 2440587.5 + Date.now() / 86_400_000, "double");
						return 0;
					},
					xCurrentTimeInt64: (_, to) => {
						wasm.poke(to, 210_866_760_000_000 + Date.now(), "i64");
						return 0;
					},
					xGetLastError: () => 0,
				},
			},
		});
	}
}
