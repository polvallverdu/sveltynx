import { isHttpError, isRedirect } from "@sveltejs/kit";
import { NetworkError } from "sveltynx/globals/fetch";
import { reportError } from "sveltynx/internal/shell";
import { exec, parse_route_id, sort_routes } from "./routing.js";
import { type Decoders, LoadError, loadServerData } from "./server-data.js";
import type { AppError, DataNode, Loaded, Manifest, RouteEntry, RouteNode, Uses } from "./types.js";

export interface Match {
	route: RouteEntry;
	params: Record<string, unknown>;
}

/** Everything a screen shows. */
export interface PageData {
	url: URL;
	route: RouteEntry | null;
	params: Record<string, unknown>;
	branch: (Loaded | undefined)[];
	error: AppError | null;
	/** Which error page to show, and how many of the layouts stay around it. */
	errorAt: { page: number | undefined; layouts: number } | null;
	status: number;
	/** The server could not be reached, so this is what it said last time. */
	offline: boolean;
}

export type LoadResult = { redirect: string } | { page: PageData };

/** Checks whether what a `load` read is still the same. */
export interface Previous {
	page: PageData;
	invalidated: (url: URL) => boolean;
	all: boolean;
}

export class Loader {
	readonly #routes: { route: RouteEntry; pattern: RegExp; params: object[] }[];

	constructor(readonly manifest: Manifest) {
		this.#routes = sort_routes([...manifest.routes]).map((route: RouteEntry) => ({
			route,
			...parse_route_id(route.id),
		}));
	}

	get decoders(): Decoders {
		return Object.fromEntries(
			Object.entries(this.manifest.hooks.transport ?? {}).map(([name, { decode }]) => [
				name,
				decode,
			]),
		);
	}

	async match(url: URL): Promise<Match | null> {
		const rerouted = await this.manifest.hooks.reroute?.({ url: new URL(url), fetch });
		const target =
			rerouted === undefined || rerouted === null ? url : new URL(String(rerouted), url);
		// `%25` stays, or a path with a percent sign in it would be decoded twice.
		const path = target.pathname.split("%25").map(decodeURI).join("%25");
		for (const { route, pattern, params } of this.#routes) {
			const found = pattern.exec(path);
			const values = found && exec(found, params, this.manifest.params as never);
			if (values) return { route, params: values };
		}
		return null;
	}

	/** Runs the `load` functions of a page, on the server and here. */
	async load(url: URL, previous?: Previous): Promise<LoadResult> {
		const match = await this.match(url);
		if (!match) {
			return {
				page: await this.#errorPage(url, null, {}, [], { status: 404, message: "Not Found" }),
			};
		}
		const { route, params } = match;
		const { nodes } = this.manifest;
		const ids = [...route.layouts, route.leaf];
		const old = (index: number) => {
			const loaded = previous?.page.branch[index];
			return loaded?.node === ids[index] ? loaded : undefined;
		};
		const isStale = (uses: Uses | undefined, parentChanged: boolean) =>
			!!previous && hasChanged(uses, previous, url, route, params, parentChanged);

		const branch: (Loaded | undefined)[] = [];
		let offline = false;
		let answered = false;
		try {
			let serverNodes: Awaited<ReturnType<typeof loadServerData>> | undefined;
			let parentChanged = false;
			const wanted = ids.map((id, index) => {
				if (id === undefined || !nodes[id]?.server) return false;
				const want = !old(index) || isStale(old(index)?.server?.uses, parentChanged);
				parentChanged ||= want;
				return want;
			});
			if (wanted.some(Boolean)) {
				serverNodes = await loadServerData(url, wanted, this.decoders);
				if (serverNodes.type === "redirect") return { redirect: serverNodes.location };
				offline = serverNodes.offline;
			}

			answered = true;
			parentChanged = false;
			const loads: Promise<Loaded | undefined>[] = [];
			ids.forEach((id, index) => {
				const answer = serverNodes?.type === "data" ? serverNodes.nodes[index] : undefined;
				const before = old(index);
				const fresh = answer && answer.type !== "skip";
				if (id === undefined) {
					loads.push(Promise.resolve(undefined));
				} else if (before && !fresh && !isStale(before.universal?.uses, parentChanged)) {
					loads.push(Promise.resolve(before));
				} else {
					parentChanged = true;
					loads.push(
						(async () => {
							if (answer?.type === "error") throw new LoadError(answer.error);
							const server = answer?.type === "data" ? answer : (before?.server ?? null);
							return this.#loadNode(id, nodes[id] as RouteNode, server, url, route, params, loads);
						})(),
					);
				}
			});
			for (const load of loads) load.catch(() => {});
			for (const load of loads) branch.push(await load);
		} catch (error) {
			if (isRedirect(error)) return { redirect: error.location };
			if (!answered) {
				// Nothing came back, such as without a connection. The layouts that are open can stay, so
				// the error takes up one screen and not the whole app.
				for (const [index, id] of route.layouts.entries()) {
					const open = old(index);
					if (id !== undefined && !open) break;
					branch.push(open);
				}
			}
			return {
				page: await this.#errorPage(
					url,
					route,
					params,
					branch,
					await this.toAppError(error, url, match),
				),
			};
		}
		return {
			page: { url, route, params, branch, error: null, errorAt: null, status: 200, offline },
		};
	}

	async #loadNode(
		id: number,
		{ universal }: RouteNode,
		server: DataNode | null,
		url: URL,
		route: RouteEntry,
		params: Record<string, unknown>,
		loads: Promise<Loaded | undefined>[],
	): Promise<Loaded> {
		if (!universal?.load) return { node: id, server, universal: null, data: server?.data ?? {} };
		const before = loads.slice();
		const uses: Uses = {
			dependencies: new Set(),
			params: new Set(),
			search_params: new Set(),
			parent: false,
			route: false,
			url: false,
		};
		let tracking = true;
		const track = (note: () => void) => {
			if (tracking) note();
		};
		const depends = (...urls: string[]) => {
			for (const name of urls) uses.dependencies.add(new URL(name, url).href);
		};
		const event = {
			url: trackUrl(url, (name) =>
				track(() => {
					if (name === null) uses.url = true;
					else uses.search_params.add(name);
				}),
			),
			params: new Proxy(params, {
				get(target, name) {
					track(() => uses.params.add(String(name)));
					return target[String(name)];
				},
			}),
			route: {
				get id() {
					track(() => {
						uses.route = true;
					});
					return route.id;
				},
			},
			data: server?.data ?? null,
			fetch: (input: string | URL | Request, init?: RequestInit) => {
				const address = new URL(input instanceof Request ? input.url : input, url);
				track(() => depends(address.href));
				return fetch(input instanceof Request ? input : address, init);
			},
			setHeaders() {},
			depends,
			async parent() {
				track(() => {
					uses.parent = true;
				});
				return Object.assign({}, ...(await Promise.all(before)).map((loaded) => loaded?.data));
			},
			untrack<T>(read: () => T): T {
				tracking = false;
				try {
					return read();
				} finally {
					tracking = true;
				}
			},
		};
		const data = ((await universal.load(event as never)) ?? null) as Record<string, unknown> | null;
		return { node: id, server, universal: { data, uses }, data: data ?? server?.data ?? {} };
	}

	async toAppError(error: unknown, url: URL, match: Match | null): Promise<AppError> {
		if (error instanceof LoadError) return error.error;
		if (isHttpError(error)) return { status: error.status, ...(error.body as AppError) };
		const isNetwork = error instanceof NetworkError;
		const status = isNetwork ? 503 : 500;
		const message = isNetwork ? "No connection" : "Internal Error";
		const handled = await this.manifest.hooks.handleError?.({
			error,
			event: { url, params: match?.params ?? {}, route: { id: match?.route.id ?? null } },
			status,
			message,
		});
		if (!isNetwork) reportError(error);
		return { status, message, ...(handled as object | undefined) };
	}

	/** The nearest `+error.svelte` around what failed, inside the layouts that did load. */
	async #errorPage(
		url: URL,
		route: RouteEntry | null,
		params: Record<string, unknown>,
		branch: (Loaded | undefined)[],
		error: AppError,
	): Promise<PageData> {
		const base = { url, route, params, error, status: error.status ?? 500, offline: false };
		if (!route) {
			// No page has this address, so only the outermost layout is certain.
			const root = this.manifest.routes[0];
			const id = root?.layouts[0];
			if (root && id !== undefined) {
				try {
					const server = this.manifest.nodes[id]?.server
						? await loadServerData(new URL("/", url), [true], this.decoders)
						: undefined;
					const answer = server?.type === "data" ? server.nodes[0] : undefined;
					const loads: Promise<Loaded | undefined>[] = [];
					const loaded = await this.#loadNode(
						id,
						this.manifest.nodes[id] as RouteNode,
						answer?.type === "data" ? answer : null,
						url,
						{ ...root, id: "" },
						{},
						loads,
					);
					return { ...base, branch: [loaded], errorAt: { page: root.errors[0], layouts: 1 } };
				} catch {
					// Then the page stands alone.
				}
			}
			return { ...base, branch: [], errorAt: { page: undefined, layouts: 0 } };
		}
		for (let depth = branch.length - 1; depth >= 0; depth--) {
			const page = route.errors[depth];
			if (page === undefined) continue;
			return {
				...base,
				branch: branch.slice(0, depth + 1),
				errorAt: { page, layouts: depth + 1 },
			};
		}
		return {
			...base,
			branch: branch.slice(0, 1),
			errorAt: { page: undefined, layouts: branch.length ? 1 : 0 },
		};
	}
}

function hasChanged(
	uses: Uses | undefined,
	{ page, invalidated, all }: Previous,
	url: URL,
	route: RouteEntry,
	params: Record<string, unknown>,
	parentChanged: boolean,
): boolean {
	if (all) return true;
	if (!uses) return false;
	if (uses.parent && parentChanged) return true;
	if (uses.route && route.id !== page.route?.id) return true;
	if (uses.url && url.pathname + url.search !== page.url.pathname + page.url.search) return true;
	for (const name of uses.search_params) {
		if (
			url.searchParams.getAll(name).join("\n") !== page.url.searchParams.getAll(name).join("\n")
		) {
			return true;
		}
	}
	for (const name of uses.params) if (params[name] !== page.params[name]) return true;
	for (const href of uses.dependencies) if (invalidated(new URL(href))) return true;
	return false;
}

/** A copy of an address that tells which parts are read. */
function trackUrl(url: URL, note: (searchParam: string | null) => void): URL {
	const copy = new URL(url);
	const search = new Proxy(copy.searchParams, {
		get(target, key) {
			const value = Reflect.get(target, key, target);
			if (typeof value !== "function") return value;
			return (...args: unknown[]) => {
				note(["get", "getAll", "has"].includes(String(key)) ? String(args[0]) : null);
				return value.apply(target, args);
			};
		},
	});
	return new Proxy(copy, {
		get(target, key) {
			if (key === "searchParams") return search;
			if (key !== "origin" && key !== "hash") note(null);
			const value = Reflect.get(target, key, target);
			return typeof value === "function" ? value.bind(target) : value;
		},
	});
}
