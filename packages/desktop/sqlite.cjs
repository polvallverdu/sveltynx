const path = require("node:path");
const { Worker } = require("node:worker_threads");

function createSQLite({ bundle, sqlite, dataDirectory }, notify) {
	const app = dataDirectory ?? path.resolve(path.dirname(bundle), "../desktop");
	const directory = path.join(app, "documents", "SQLite");
	let worker;
	let closed = false;
	let workerError;
	let next = 1;
	const pending = new Map();

	function fail(error) {
		for (const call of pending.values()) call.reject(error);
		pending.clear();
	}

	function start() {
		const thread = new Worker(path.join(__dirname, "sqlite", "worker.cjs"), {
			workerData: { addon: sqlite },
		});
		thread.on("message", ({ id, value, error, changes }) => {
			const call = pending.get(id);
			if (!call) return;
			pending.delete(id);
			if (changes && !closed) notify("SQLite.changes", changes);
			if (error) call.reject(Object.assign(new Error(error.message), { nativeCode: error.code }));
			else call.resolve(value instanceof Uint8Array ? Buffer.from(value) : value);
		});
		thread.on("error", (error) => {
			workerError = error;
			fail(error);
		});
		thread.on("exit", (code) => {
			worker = undefined;
			workerError ??= new Error(`The SQLite worker exited with code ${code}`);
			fail(workerError);
		});
		return thread;
	}

	function invoke(method, ...args) {
		if (closed) throw new Error("SQLite is closed");
		if (workerError) throw workerError;
		worker ??= start();
		const id = next++;
		return new Promise((resolve, reject) => {
			pending.set(id, { resolve, reject });
			try {
				worker.postMessage({ id, method, args });
			} catch (error) {
				pending.delete(id);
				reject(error);
			}
		});
	}

	const methods = new Map(
		[
			"open",
			"delete",
			"encrypt",
			"close",
			"inTransaction",
			"exec",
			"serialize",
			"backup",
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
			"invertedChangeset",
			"invert",
			"apply",
		].map((method) => [method, (...args) => invoke(method, ...args)]),
	);
	methods.set("$observe", () => undefined);
	return {
		constants: { directory },
		methods,
		close() {
			closed = true;
			fail(new Error("SQLite is closed"));
			void worker?.terminate();
		},
	};
}

module.exports = { createSQLite };
