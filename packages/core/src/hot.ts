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

declare const __webpack_require__: { h(): string; p: string; lynxHMRLoad?: unknown };
declare const lynx: {
	getJSContext(): Context;
	getDevtool?(): {
		replaceStyleSheetByIdWithBase64(id: number, content: string, entry?: string): void;
	};
};
declare function __FlushElementTree(): void;
declare const console: { warn(...values: unknown[]): void; info(...values: unknown[]): void };

/** Only a component or a style is replaced. Other modules may have done things that stay. */
export const isReplaceable = (id: string | number): boolean =>
	/\.svelte$|\.css$|\.css!=!|[\\/]css-extract-webpack-plugin[\\/]/.test(String(id));

/** The dev server as the phone reaches it, which may not be the address the build knows. */
let server = "";

async function read(file: string): Promise<string | undefined> {
	const url = `${server}/${file}`;
	const response = await call("fetch", { url, method: "GET", headers: [] });
	if (response.status === 404) return undefined;
	if (response.status !== 200) throw new Error(`${url}: ${response.status}`);
	if (typeof response.body !== "string") throw new Error(`${url} is not text`);
	return response.body;
}

/** Where Lynx's runtime would call `lynx.requireModuleAsync`, which the main thread lacks. */
function load(url: string, done: Done): void {
	read(url.slice(__webpack_require__.p.length)).then(
		(text) => {
			if (text === undefined) {
				done(Object.assign(new Error(`${url} is not there`), { code: "MODULE_NOT_FOUND" }));
			} else if (/\.json$/.test(url)) {
				done(null, JSON.parse(text));
			} else {
				const module = { exports: {} };
				// The code is Rspack's, from the computer that built the app.
				new Function("module", "exports", text)(module, module.exports);
				done(null, module.exports);
			}
		},
		(error: Error) => done(error),
	);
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

/** Steps from the running build to `hash`, one build at a time. False if one step cannot be made. */
export async function update(hot: Hot, hash: string): Promise<boolean> {
	for (let step = 0; step < 20; step++) {
		if (__webpack_require__.h() === hash) return true;
		if (hot.status() !== "idle") return false;
		const changed = await hot.check(false);
		if (!changed) return false;
		const refused = changed.filter((id) => !isReplaceable(id));
		if (refused.length) {
			console.info(`[sveltynx] ${refused.join(", ")} changed, so the app loads again`);
			return false;
		}
		const isStyle = changed.some((id) => /\.css(?:$|!=!)/.test(String(id)));
		await hot.apply({});
		if (isStyle) await restyle();
	}
	return false;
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
				console.warn(`[sveltynx] ${error.message}`);
				return false;
			})
			.then((done) => void call("phone", "hotUpdated", done));
	});
}

listen(import.meta.webpackHot);
