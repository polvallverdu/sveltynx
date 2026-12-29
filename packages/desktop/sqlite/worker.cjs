const fs = require("node:fs");
const path = require("node:path");
const { fileURLToPath } = require("node:url");
const { parentPort, workerData } = require("node:worker_threads");

const { Database, encrypt } = require(workerData.addon);
const connections = new Map();
let nextId = 1;

function failure(code, message) {
	return Object.assign(new Error(message), { code });
}

function connection(id) {
	const found = connections.get(id);
	if (!found) throw failure("ERR_ACCESS_CLOSED_RESOURCE", "Access to closed resource");
	return found;
}

function resolve(file) {
	if (file === ":memory:") return file;
	return path.resolve(file.startsWith("file:") ? fileURLToPath(file) : file);
}

function plain(value) {
	if (typeof value?.$bytes === "string") return Buffer.from(value.$bytes, "base64");
	if (Array.isArray(value?.$text)) return value.$text.join("\0");
	return value;
}

function parameters(value) {
	if (Array.isArray(value)) return value.map(plain);
	if (value && typeof value === "object") {
		return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, plain(entry)]));
	}
	return value;
}

function open(filename, options, data) {
	const file = resolve(filename);
	const {
		enableChangeListener = false,
		finalizeUnusedStatementsBeforeClosing = true,
		encryptionKey,
	} = options;
	if (!data && !options.useNewConnection) {
		for (const [id, entry] of connections) {
			if (
				!entry.separate &&
				entry.file === file &&
				entry.watch === enableChangeListener &&
				entry.finalize === finalizeUnusedStatementsBeforeClosing &&
				entry.encryptionKey === encryptionKey
			) {
				entry.references++;
				return id;
			}
		}
	}
	if (file !== ":memory:") fs.mkdirSync(path.dirname(file), { recursive: true });
	const db = new Database(file, data, enableChangeListener, encryptionKey);
	const id = nextId++;
	connections.set(id, {
		db,
		file: data ? null : file,
		references: 1,
		separate: options.useNewConnection ?? false,
		watch: enableChangeListener,
		finalize: finalizeUnusedStatementsBeforeClosing,
		encryptionKey,
	});
	return id;
}

function close(id, found) {
	if (found.references > 1) {
		found.references--;
	} else {
		found.db.close(found.finalize);
		connections.delete(id);
	}
}

function encryptFile(filename, key, oldKey) {
	const file = resolve(filename);
	for (const entry of connections.values()) {
		if (entry.file === file)
			throw failure("ERR_ENCRYPT_DATABASE", "Encrypt the database before you open it");
	}
	return encrypt(file, key, oldKey);
}

function remove(filename) {
	const file = resolve(filename);
	for (const entry of connections.values()) {
		if (entry.file === file) throw failure("ERR_DELETE_DATABASE", "Close the database first");
	}
	if (file === ":memory:") return;
	try {
		fs.unlinkSync(file);
	} catch (error) {
		const code = error.code === "ENOENT" ? "ERR_DATABASE_NOT_FOUND" : "ERR_DELETE_DATABASE_FILE";
		throw failure(code, error.message);
	}
	for (const suffix of ["-journal", "-wal", "-shm"]) {
		try {
			fs.rmSync(file + suffix, { force: true });
		} catch {
			// The database was already removed.
		}
	}
}

const dbMethods = new Set([
	"inTransaction",
	"exec",
	"serialize",
	"loadExtension",
	"prepare",
	"fetch",
	"query",
	"reset",
	"finalize",
	"createSession",
	"closeSession",
	"attach",
	"enable",
	"changeset",
	"invert",
	"apply",
]);

parentPort.on("message", ({ id, method, args: encoded }) => {
	let changed;
	try {
		const args = encoded.map((value, index) =>
			index === 2 && (method === "fetch" || method === "query") ? parameters(value) : plain(value),
		);
		let value;
		if (method === "open") {
			value = open(...args);
		} else if (method === "encrypt") {
			value = encryptFile(...args);
		} else if (method === "delete") {
			remove(...args);
		} else {
			const [dbId, ...rest] = args;
			const found = connection(dbId);
			const { db } = found;
			if (method === "close") {
				close(dbId, found);
			} else {
				changed = found;
				if (method === "backup") {
					const [name, source, sourceName] = rest;
					db.backup(name, connection(source).db, sourceName);
				} else if (method === "invertedChangeset") {
					value = db.invert(db.changeset(rest[0]));
				} else if (dbMethods.has(method)) {
					value = db[method](...rest);
				} else {
					throw failure("ERR_METHOD_MISSING", "Unknown SQLite method");
				}
			}
		}
		const changes = changed?.watch ? changed.db.changes() : null;
		parentPort.postMessage({ id, value, changes });
	} catch (error) {
		const changes = changed?.watch ? changed.db.changes() : null;
		parentPort.postMessage({
			id,
			error: { code: error.code ?? "ERR_INTERNAL_SQLITE_ERROR", message: error.message },
			changes,
		});
	}
});
