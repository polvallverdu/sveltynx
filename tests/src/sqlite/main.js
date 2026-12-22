// What `sqlite-tabs.test.js` drives. It has no SvelteKit, as only the package is of interest.
import * as SQLite from "@sveltynx/sqlite";
import { SQLiteStorage } from "@sveltynx/sqlite/kv-store";

/** A worker with the code of the first versions, which kept the files as long as the tab was open. */
const older = (sql) =>
	new Promise((resolve, reject) => {
		const worker = new Worker(new URL("./older.worker.js", import.meta.url), { type: "module" });
		worker.onmessage = ({ data }) =>
			"error" in data ? reject(new Error(data.error)) : resolve(data);
		worker.postMessage(sql);
		window.olderWorker = worker;
	});

Object.assign(window, { SQLite, SQLiteStorage, older, isLoaded: true });
