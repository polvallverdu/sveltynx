/**
 * Puts changed components into the running app, in `sveltynx dev`. Rspack's own runtime does the
 * work; this gives it a way to load files on the main thread. After each build the phone's
 * `DevServer` asks, through `background.ts`, and loads the whole app again when the answer is no.
 */
import { call } from "./bridge.js";

interface Hot {
	status(): string;
	check(autoApply: false): Promise<(string | number)[] | null>;
	apply(options?: object): Promise<(string | number)[]>;
}
interface Context {
	addEventListener(type: string, listener: (event: { data: unknown }) => void): void;
}
type Done = (error: Error | null, result?: unknown) => void;

declare const __webpack_require__: {
	h(): string;
	p: string;
	hmrF(): string;
	hu(chunk: string): string;
	lynxHMRLoad?: unknown;
};
declare const lynx: {
	getJSContext(): Context;
	getDevtool?(): {
		replaceStyleSheetByIdWithBase64(id: number, content: string, entry?: string): void;
	};
};
declare function __FlushElementTree(): void;
declare const console: { warn(...values: unknown[]): void; info(...values: unknown[]): void };

/**
 * Only a component, a style or a file of remote functions is replaced, which has only their names on
 * the phone. Other modules may have done things that stay.
 */
export const isReplaceable = (id: string | number): boolean =>
	/\.svelte$|[\\/.]remote\.[jt]s$|\.css$|\.css!=!|[\\/]css-extract-webpack-plugin[\\/]/.test(
		String(id),
	);

/** The dev server as the phone reaches it, which may not be the address the build knows. */
let server = "";

/** A file of the dev server, or undefined if it has none by that name. */
async function read(file: string): Promise<string | undefined> {
	const url = `${server}/${file}`;
	const response = await call("fetch", { url, method: "GET", headers: [] });
	if (response.status === 404) return undefined;
	if (response.status !== 200) throw new Error(`${url}: ${response.status}`);
	if (typeof response.body !== "string") throw new Error(`${url} is not text`);
	return response.body;
}

type Runtime = (require: unknown) => void;
interface Chunk {
	modules: Record<string, unknown>;
	runtime?: Runtime;
}
/** Builds from the running one to the newest, as one: a later build's module replaces an earlier one's. */
export interface Steps {
	manifest: { c: string[]; r: string[]; m: string[] };
	chunks: Map<string, Chunk>;
	changed: string[];
}

const run = (text: string): Chunk => {
	const module = { exports: {} as Chunk };
	// The code is Rspack's, from the computer that built the app.
	new Function("module", "exports", text)(module, module.exports);
	return module.exports;
};

/**
 * Reads the updates from `from` to `to`. Each one names the build after it. A build that failed is
 * in the way only until the next one, which replaces its modules.
 */
export async function collect(
	from: string,
	to: string,
	names: { manifest(hash: string): string; chunk(id: string, hash: string): string },
	read: (file: string) => Promise<string | undefined>,
): Promise<Steps | undefined> {
	const c = new Set<string>();
	const r = new Set<string>();
	const m = new Set<string>();
	const chunks = new Map<string, { modules: Record<string, unknown>; runtimes: Runtime[] }>();
	let hash = from;
	for (let step = 0; hash !== to; step++) {
		const text = step < 50 && (await read(names.manifest(hash)));
		if (!text) return undefined;
		const manifest = JSON.parse(text) as Steps["manifest"];
		for (const id of manifest.r) r.add(id);
		for (const id of manifest.m) m.add(id);
		let next: string | undefined;
		for (const id of manifest.c) {
			c.add(id);
			const code = await read(names.chunk(id, hash));
			if (code === undefined) return undefined;
			next ??= /\.h = \(\) => \("(\w+)"\)/.exec(code)?.[1];
			const update = run(code);
			const chunk = chunks.get(id) ?? { modules: {}, runtimes: [] };
			chunks.set(id, chunk);
			for (const [name, factory] of Object.entries(update.modules)) {
				chunk.modules[name] = factory;
				m.delete(name);
			}
			if (update.runtime) chunk.runtimes.push(update.runtime);
		}
		if (!next) return undefined;
		hash = next;
	}
	const merged = new Map<string, Chunk>();
	const changed = new Set<string>(m);
	for (const [id, { modules, runtimes }] of chunks) {
		for (const name of Object.keys(modules)) changed.add(name);
		merged.set(id, {
			modules,
			runtime: (require) => {
				for (const runtime of runtimes) runtime(require);
			},
		});
	}
	return { manifest: { c: [...c], r: [...r], m: [...m] }, chunks: merged, changed: [...changed] };
}

/** What `load` hands to Rspack's runtime for the next check. */
let steps: Steps | undefined;

/** Where Lynx's runtime would call `lynx.requireModuleAsync`, which the main thread lacks. */
function load(url: string, done: Done): void {
	const id = [...(steps?.chunks.keys() ?? [])].find((id) =>
		url.endsWith(__webpack_require__.hu(id)),
	);
	const chunk = id === undefined ? undefined : steps?.chunks.get(id);
	if (!steps) done(Object.assign(new Error("No update"), { code: "MODULE_NOT_FOUND" }));
	else if (/\.json$/.test(url)) done(null, steps.manifest);
	else if (chunk) done(null, chunk);
	else done(new Error(`${url} is not in the update`));
}

/** Lynx's CSS update holds the whole style sheet of the app, encoded as a bundle. */
async function restyle(): Promise<void> {
	const text = await read("__sveltynx/css");
	const devtool = lynx.getDevtool?.();
	if (!text || !devtool) throw new Error("The styles cannot be replaced");
	const { content, deps } = JSON.parse(text) as { content: string; deps: Record<string, string[]> };
	for (const id of deps["0"] ?? []) devtool.replaceStyleSheetByIdWithBase64(Number(id), content);
	devtool.replaceStyleSheetByIdWithBase64(0, content);
	__FlushElementTree();
}

/** Puts the build `hash` in. False if it cannot be. */
export async function update(hot: Hot, hash: string): Promise<boolean> {
	const from = __webpack_require__.h();
	if (from === hash) return true;
	if (hot.status() !== "idle") return false;
	const names = {
		manifest: (at: string) => __webpack_require__.hmrF().replace(from, at),
		chunk: (id: string, at: string) => __webpack_require__.hu(id).replace(from, at),
	};
	const found = await collect(from, hash, names, read);
	if (!found) return false;
	const refused = found.changed.filter((id) => !isReplaceable(id));
	if (refused.length) {
		console.info(`[sveltynx] ${refused.join(", ")} changed, so the app loads again`);
		return false;
	}
	steps = found;
	try {
		if (!(await hot.check(false))) return false;
		await hot.apply({});
	} finally {
		steps = undefined;
	}
	if (found.changed.some((id) => /\.css(?:$|!=!)/.test(id))) await restyle();
	return __webpack_require__.h() === hash;
}

declare global {
	interface ImportMeta {
		/** Rspack's, when the build replaces modules. Any module's has the functions for all. */
		readonly webpackHot?: Hot;
	}
}

function listen(hot: Hot | undefined): void {
	if (!hot) return;
	__webpack_require__.lynxHMRLoad = load;
	let running = Promise.resolve();
	lynx.getJSContext().addEventListener("sveltynx:hot", ({ data }) => {
		const { hash, server: address } = data as { hash: string; server: string };
		server = address.replace(/\/$/, "");
		running = running
			.then(() => update(hot, hash))
			.catch((error: Error) => {
				console.warn(`[sveltynx] ${error.message}\n${error.stack}`);
				return false;
			})
			.then((done) => void call("phone", "hotUpdated", done));
	});
}

listen(import.meta.webpackHot);
