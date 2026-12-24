/**
 * What SvelteKit's own client gives its remote functions, from the phone's router. The build puts
 * this in place of SvelteKit's `client.js`, `$app/state`, `$app/paths` and transport, and only for
 * the files in its `remote-functions`. An app without remote functions has none of it.
 */
import { tick } from "svelte";
import { fetch as send } from "sveltynx/globals/fetch";
import { FormData } from "sveltynx/globals/form-data";
import { getRouter, onRouter } from "./router.js";
import type { AppError } from "./types.js";

/** Set by the build: the folder of SvelteKit's own addresses, `_app` unless the app changes it. */
declare const __SVELTYNX_APP_DIR__: string;

export { navigating, page } from "./state.js";
export const app_dir = __SVELTYNX_APP_DIR__;
export const base = "";

type Coder = (value: unknown) => unknown;
/** The app's own types, from `transport` in its hooks. */
export const encoders: Record<string, Coder> = {};
export const decoders: Record<string, Coder> = {};
export const app = { encoders, decoders };

interface Query extends PromiseLike<unknown> {
	refresh(): Promise<void>;
	reset(): void;
	start(): void;
}
type Entries = Map<string, Map<string, { resource: Query }>>;
/** Every query that is on a screen, by its function and then its argument. */
export const query_map: Entries = new Map();
/** `query.live` is not on the phone, so this stays empty. */
export const live_query_map: Entries = new Map();
/** On the website these hold what the server drew the page with. */
export const query_responses: Record<string, unknown> = {};
export const prerender_responses: Record<string, unknown> = {};

const queries = () =>
	[...query_map.values()].flatMap((entries) =>
		[...entries.values()].map((entry) => entry.resource),
	);

onRouter({
	connect({ loader }) {
		for (const [name, { encode, decode }] of Object.entries(
			loader.manifest.hooks.transport ?? {},
		)) {
			encoders[name] = encode;
			decoders[name] = decode;
		}
	},
	refresh() {
		for (const query of queries()) void query.refresh();
		// Those of a screen that closed meanwhile are gone. One that fails says so where it is shown.
		const ready = (query: Query) => query.then(undefined, () => {});
		return async () => void (await Promise.all(queries().map(ready)));
	},
	reset() {
		const open = new Set(queries());
		for (const query of open) query.reset();
		return () =>
			void tick()
				.then(tick)
				.then(() => {
					for (const query of queries()) if (open.has(query)) query.start();
				});
	},
});

/** The app does not look for a newer version of the website. The store or an update brings one. */
export function notify_version(): void {}

/** The server answered with a redirect. As after a form action, its page takes the screen's place. */
export const _goto = (address: string, options: { refreshAll?: boolean } = {}): Promise<void> =>
	getRouter().goto(address, { replaceState: true, refreshAll: options.refreshAll ?? false });

export const refreshAll = (): Promise<void> => getRouter().refresh(() => true, true);

export const handle_error = (error: unknown, { url }: { url: URL }): Promise<AppError> =>
	getRouter().loader.toAppError(error, url, null);

export async function set_nearest_error_page(error: AppError): Promise<void> {
	const { status = 500 } = error;
	await getRouter().applyAction({ type: "error", status, error });
}

/**
 * The phone's `fetch`. What a query said last is there without a connection, as with a `load`. A form
 * with files goes as a browser would send it, with a type of its own.
 */
export function fetch(url: string, init: Parameters<typeof send>[1] = {}) {
	const headers: Record<string, string> = { ...(init.headers as Record<string, string>) };
	if (!init.method) headers["x-sveltynx-offline"] = "1";
	if (init.body instanceof FormData) delete headers["Content-Type"];
	return send(url, { ...init, headers });
}
export const dev_fetch = fetch;
