import { settled } from "svelte";
import { openUrl } from "sveltynx/device";
import { setFetchBase } from "sveltynx/globals/fetch";
import { call } from "sveltynx/internal/bridge";
import { onShellProps, startProps } from "sveltynx/internal/shell";
import { setImageBase } from "sveltynx/renderer";
import { Loader, type LoadResult, type PageData } from "./load.js";
import type { ActionResult } from "./server-data.js";
import { Signal } from "./signal.svelte.js";
import type { AppError, Manifest } from "./types.js";

export type Page = {
	readonly url: URL;
	readonly params: Record<string, unknown>;
	readonly route: { id: string | null };
	readonly status: number;
	readonly error: unknown;
	readonly data: Record<string, unknown>;
	readonly form: unknown;
	readonly state: Record<string, unknown>;
	readonly shallow: null;
};

/** What the queries of remote functions do when the router loads the data again. */
interface Remote {
	connect(router: Router): void;
	/** Asks for all of them again. What it returns waits for the answers. */
	refresh(): () => Promise<void>;
	/** Makes them forget their answers. What it returns asks for those still on a screen. */
	reset(): () => void;
}
let remote: Remote | undefined;
/** `remote-client.ts` calls it, which is in the app only with a remote function. */
export function onRouter(hooks: Remote): void {
	remote = hooks;
}

let lastKey = 0;

/** One open screen. It keeps its own `page`, since the screens under the top one stay alive. */
export class Entry {
	readonly key = ++lastKey;
	readonly content: Signal<PageData>;
	/** How many headers with the system's navigation bar are on this screen. */
	readonly bars = new Signal(0);
	readonly form = new Signal<unknown>(null);
	readonly state = new Signal<Record<string, unknown>>({});
	readonly page: Page;

	constructor(content: PageData, state: Record<string, unknown> = {}) {
		this.content = new Signal(content);
		this.state = new Signal(state);
		const entry = this;
		this.page = {
			get url() {
				return entry.content.value.url;
			},
			get params() {
				return entry.content.value.params;
			},
			get route() {
				return { id: entry.content.value.route?.id ?? null };
			},
			get status() {
				return entry.content.value.status;
			},
			get error() {
				return entry.content.value.error;
			},
			get data() {
				return Object.assign({}, ...entry.content.value.branch.map((node) => node?.data));
			},
			get form() {
				return entry.form.value;
			},
			get state() {
				return entry.state.value;
			},
			shallow: null,
		};
	}

	get url(): URL {
		return this.content.peek().url;
	}
	get href(): string {
		return this.url.pathname + this.url.search;
	}
}

type NavigationType = "enter" | "form" | "link" | "goto" | "popstate" | "leave";
export interface Navigation {
	from: Target | null;
	to: Target | null;
	type: NavigationType;
	willUnload: boolean;
	delta?: number;
	complete: Promise<void>;
}
export interface Target {
	url: URL;
	params: Record<string, unknown>;
	route: { id: string | null };
}
type BeforeNavigate = Navigation & { cancel(): void };

export interface GotoOptions {
	replaceState?: boolean;
	replace?: boolean;
	state?: Record<string, unknown>;
	invalidateAll?: boolean;
	refreshAll?: boolean;
	invalidate?: (string | URL | ((url: URL) => boolean))[];
	noScroll?: boolean;
	keepFocus?: boolean;
}
/** A link in the app opens on the tab it is on. One from outside opens on the tab it belongs to. */
type OpenOptions = GotoOptions & { tab?: string };

const withoutHash = ({ origin, pathname, search }: URL): string => origin + pathname + search;

const target = ({ url, params, route }: PageData): Target => ({
	url,
	params,
	route: { id: route?.id ?? null },
});

/**
 * SvelteKit's router for a phone. `src/routes` says what an address shows, and instead of one page
 * that changes there is a stack of screens, or one for each tab. The phone moves between them.
 */
export class Router {
	/** The open screens of each tab, by the tab's address. Without tabs there is one, named "". */
	readonly stacks = new Signal<ReadonlyMap<string, readonly Entry[]>>(new Map([["", []]]));
	readonly active = new Signal("");
	readonly navigating = new Signal<Navigation | null>(null);
	readonly loader: Loader;
	readonly #origin: string;
	#tabs: readonly string[] = [];
	#current = 0;
	/** What `preloadData` loaded last. The next navigation takes it, if it goes there. */
	#preloaded: { address: string; result: Promise<LoadResult> } | undefined;

	readonly before = new Set<(navigation: BeforeNavigate) => void>();
	readonly on = new Set<(navigation: Navigation) => unknown>();
	readonly after = new Set<(navigation: Navigation) => void>();

	/** The queries of SvelteKit's remote functions, in an app that has some. */
	readonly #remote = remote;

	constructor(manifest: Manifest) {
		this.loader = new Loader(manifest);
		this.#origin = startProps().server || manifest.server || "http://app.invalid";
		setFetchBase(this.#origin);
		setImageBase(this.#origin);
	}

	stack(tab: string): readonly Entry[] {
		return this.stacks.value.get(tab) ?? [];
	}
	get top(): Entry | undefined {
		return this.stacks.value.get(this.active.value)?.at(-1);
	}
	get #top(): Entry | undefined {
		return this.stacks.peek().get(this.active.peek())?.at(-1);
	}

	resolve(address: string | URL): URL {
		return new URL(address, this.#top?.content.peek().url ?? this.#origin);
	}

	/** Opens the page a link or the last run asks for. */
	async start(): Promise<void> {
		await this.loader.manifest.hooks.init?.();
		let lastOpened: string | undefined;
		onShellProps(({ openedLink, openedAt }) => {
			// The link comes again with any other news, such as the keyboard opening.
			if (!openedLink || openedAt === lastOpened) return;
			lastOpened = openedAt;
			const address = this.#fromLink(openedLink);
			void this.goto(address, { tab: this.#tabOf(address) });
		});
		const { link, history } = startProps();
		const addresses: string[] = link ? [...new Set(["/", this.#fromLink(link)])] : [];
		// An update of the app can take away a page that was open.
		for (const address of !link && history ? (JSON.parse(history) as string[]) : []) {
			if (await this.loader.match(this.resolve(address))) addresses.push(address);
		}
		const last = addresses.at(-1) ?? "/";
		await this.goto(last, {}, "enter");
		// The ones below open behind it, so going back has somewhere to go.
		const below: Entry[] = [];
		for (const address of addresses.slice(0, -1)) {
			const result = await this.loader.load(this.resolve(address));
			if ("page" in result && !result.page.error) below.push(new Entry(result.page));
		}
		const tab = this.active.peek();
		const stack = this.stacks.peek().get(tab) ?? [];
		const isFirst = ({ url }: Entry) => this.#tabAt(url) === tab;
		// Nothing goes under the first page of a tab.
		if (this.#top && isFirst(this.#top)) return;
		const hrefs = new Set(stack.map(({ href }) => href));
		const missing = below.filter(({ href }) => !hrefs.has(href) && this.#tabOf(href) === tab);
		if (!missing.length) return;
		// `#addFirst` may have opened the first page already, without the search that it had.
		const others = missing.some(isFirst) ? stack.filter((entry) => !isFirst(entry)) : stack;
		this.#setStack(tab, [...missing, ...others]);
	}

	/** `my-app://posts/1` and `https://example.com/posts/1` are both the page `/posts/1`. */
	#fromLink(link: string): string {
		const url = new URL(link);
		const isWeb = url.protocol === "https:" || url.protocol === "http:";
		const path = isWeb ? url.pathname : `/${url.hostname}${url.pathname}`.replace(/\/+/g, "/");
		return (path.length > 1 ? path.replace(/\/$/, "") : path) + url.search + url.hash;
	}

	/** Loads a page that the user is about to open, and keeps it for the next navigation. */
	preload(href: string): Promise<LoadResult> {
		const url = this.resolve(href);
		const address = withoutHash(url);
		if (this.#preloaded?.address === address) return this.#preloaded.result;
		const page = this.#top?.content.peek();
		const result = this.loader.load(url, page && { page, all: false, invalidated: () => false });
		const kept = { address, result };
		this.#preloaded = kept;
		const forget = () => {
			if (this.#preloaded === kept) this.#preloaded = undefined;
		};
		// The next try can go better.
		result.then((loaded) => {
			if ("page" in loaded && (loaded.page.error || loaded.page.offline)) forget();
		}, forget);
		return result;
	}

	async goto(
		address: string | URL,
		options: OpenOptions = {},
		type: NavigationType = "goto",
		redirects = 0,
	): Promise<void> {
		const url = this.resolve(address);
		if (url.origin !== this.#origin) {
			await openUrl(url.href);
			return;
		}
		const from = this.#top;
		const attempt = ++this.#current;
		let done = () => {};
		const match = await this.loader.match(url);
		const navigation: Navigation = {
			from: from ? target(from.content.peek()) : null,
			to: { url, params: match?.params ?? {}, route: { id: match?.route.id ?? null } },
			type,
			willUnload: false,
			complete: new Promise((resolve) => {
				done = resolve;
			}),
		};
		if (!redirects && type !== "enter") {
			let cancelled = false;
			for (const listener of this.before) {
				listener({
					...navigation,
					cancel: () => {
						cancelled = true;
					},
				});
			}
			if (cancelled) return done();
		}
		this.navigating.value = navigation;

		const all = options.invalidateAll || options.refreshAll || false;
		const invalidated = (options.invalidate ?? []).map((item) =>
			typeof item === "function"
				? item
				: (url: URL) => url.href === new URL(item, this.#origin).href,
		);
		const preloaded = this.#preloaded;
		this.#preloaded = undefined;
		const isLoaded = preloaded?.address === withoutHash(url) && !all && !invalidated.length;
		let result: LoadResult;
		try {
			result = await (isLoaded
				? preloaded.result
				: this.loader.load(
						url,
						from && {
							page: from.content.peek(),
							all,
							invalidated: (url) => invalidated.some((is) => is(url)),
						},
					));
		} catch (error) {
			if (attempt === this.#current) this.navigating.value = null;
			done();
			throw error;
		}
		// Another one started meanwhile, and the user wants that one.
		if (attempt !== this.#current) return done();
		if ("redirect" in result) {
			if (redirects >= 20)
				throw new Error(`Too many redirects, the last one to ${result.redirect}`);
			await this.goto(new URL(result.redirect, url), options, type, redirects + 1);
			return done();
		}

		for (const listener of this.on) await listener(navigation);
		const askAgain = all ? this.#remote?.reset() : undefined;
		this.#show({ ...result.page, url }, options);
		this.navigating.value = null;
		// A page with an `await` opens when it is ready, and the one before it stays until then.
		await settled();
		askAgain?.();
		done();
		if (attempt === this.#current) for (const listener of this.after) listener(navigation);
		if (all || invalidated.length) {
			await this.#refreshBelow((url) => invalidated.some((is) => is(url)), all);
		}
	}

	#show(page: PageData, options: OpenOptions): void {
		const href = page.url.pathname + page.url.search;
		const own = this.#tabAt(page.url);
		const tab = own ?? options.tab ?? this.active.peek();
		const stack = this.stacks.peek().get(tab) ?? [];
		const state = options.state ?? {};

		// Going to a screen that is open goes back to it, as after adding something to a list. The first
		// page of a tab is one screen, whatever is searched for on it.
		const open = stack.findIndex(
			(entry) => entry.href === href || (own !== undefined && this.#tabAt(entry.url) === own),
		);
		if (open >= 0) {
			const entry = stack[open] as Entry;
			entry.content.value = page;
			entry.state.value = state;
			entry.form.value = null;
			this.stacks.value = new Map(this.stacks.peek()).set(tab, stack.slice(0, open + 1));
			this.active.value = tab;
			this.#keepHistory();
			return;
		}
		const replace = (options.replaceState || options.replace) && stack.length > 0;
		const kept = replace ? stack.slice(0, -1) : stack;
		this.stacks.value = new Map(this.stacks.peek()).set(tab, [...kept, new Entry(page, state)]);
		this.active.value = tab;
		this.#keepHistory();
		// A link from outside went straight to a page inside a tab that was not open yet.
		if (!stack.length && tab && tab !== own) void this.#addFirst(tab);
	}

	#setStack(tab: string, stack: readonly Entry[]): void {
		this.stacks.value = new Map(this.stacks.peek()).set(tab, stack);
		this.#keepHistory();
	}

	#keepHistory(): void {
		const open = this.stacks.peek().get(this.active.peek()) ?? [];
		void call("phone", "keepHistory", JSON.stringify(open.map(({ href }) => href)));
	}

	/** The user left a screen with the phone's own gesture or button, or the app asks for it. */
	back(entry = this.#top): void {
		const tab = this.active.peek();
		const stack = this.stacks.peek().get(tab) ?? [];
		const index = entry ? stack.indexOf(entry) : -1;
		if (index < 1) return;
		const from = stack.at(-1) as Entry;
		const to = stack[index - 1] as Entry;
		this.#setStack(tab, stack.slice(0, index));
		const navigation: Navigation = {
			from: target(from.content.peek()),
			to: target(to.content.peek()),
			type: "popstate",
			willUnload: false,
			delta: index - stack.length,
			complete: Promise.resolve(),
		};
		for (const listener of this.after) listener(navigation);
	}

	/** Runs the `load` functions again that use what changed, on every open screen. */
	async refresh(invalidated: (url: URL) => boolean, all: boolean): Promise<void> {
		const entry = this.#top;
		if (!entry) return;
		this.#preloaded = undefined;
		const page = entry.content.peek();
		const answers = all ? this.#remote?.refresh() : undefined;
		const result = await this.loader.load(page.url, { page, invalidated, all });
		if ("redirect" in result) return this.goto(result.redirect, { replaceState: true });
		entry.content.value = result.page;
		await this.#refreshBelow(invalidated, all);
		await answers?.();
	}

	/**
	 * A browser loads a page again when the user goes back to it. A screen here stays open under the
	 * others, so it would show a list without what was just added to it, or the data of who signed
	 * out. This closes the screens whose `load` now sends the user elsewhere.
	 */
	async #refreshBelow(invalidated: (url: URL) => boolean, all: boolean): Promise<void> {
		const top = this.#top;
		for (const [tab, stack] of this.stacks.peek()) {
			const closed = new Set<Entry>();
			await Promise.all(
				stack.map(async (entry) => {
					if (entry === top) return;
					const page = entry.content.peek();
					const result = await this.loader.load(page.url, {
						page,
						invalidated,
						all,
					});
					if ("redirect" in result) closed.add(entry);
					else if (!result.page.error) entry.content.value = result.page;
				}),
			);
			const now = this.stacks.peek().get(tab);
			if (closed.size && now)
				this.#setStack(
					tab,
					now.filter((entry) => !closed.has(entry)),
				);
		}
	}

	/** Puts the nearest `+error.svelte` in the place of a page, or of the layout at `depth`. */
	showError(entry: Entry, error: AppError, depth = Number.POSITIVE_INFINITY): void {
		const page = entry.content.peek();
		const errors = page.route?.errors ?? [];
		let at = Math.min(errors.length, depth) - 1;
		while (at >= 0 && errors[at] === undefined) at--;
		const layouts = Math.max(at + 1, 1);
		entry.content.value = {
			...page,
			error,
			status: error.status ?? 500,
			branch: page.branch.slice(0, layouts),
			errorAt: { page: errors[at], layouts },
		};
	}

	/** What a `<svelte:boundary>` gets of an error, after the app's own `handleError`. */
	toAppError(error: unknown): Promise<AppError> {
		const page = this.#top?.content.peek();
		const match = page?.route ? { route: page.route, params: page.params } : null;
		return this.loader.toAppError(error, page?.url ?? this.resolve("/"), match);
	}

	async applyAction(result: ActionResult, from = this.#top): Promise<void> {
		if (result.type === "redirect") {
			// The form is done, so its screen gives its place to the one that follows.
			return this.goto(result.location, { replaceState: true, refreshAll: true }, "form");
		}
		if (!from) return;
		if (result.type === "error") {
			this.showError(from, { ...result.error, status: result.status ?? 500 });
			return;
		}
		from.form.value = result.data ?? null;
		from.content.value = { ...from.content.peek(), status: result.status };
	}

	/** The tab whose first page an address is, also with a search after it. */
	#tabAt({ pathname, search }: URL): string | undefined {
		const find = (href: string) => this.#tabs.find((tab) => tab === href);
		return find(pathname + search) ?? find(pathname);
	}

	/** The tab an address belongs to: the one whose own address it starts with. */
	#tabOf(href: string): string {
		const path = href.replace(/[?#].*/, "");
		const inside = this.#tabs.filter(
			(tab) => path === tab || path.startsWith(tab === "/" ? "/" : `${tab}/`),
		);
		return inside.sort((a, b) => b.length - a.length)[0] ?? this.#tabs[0] ?? "";
	}

	/** `<Tabs>` came onto the page: the open screens move into the tab they belong to. */
	addTabs(tabs: readonly string[]): () => void {
		const top = this.#top;
		const before = this.stacks.peek().get(this.active.peek()) ?? [];
		this.#tabs = tabs;
		const tab = this.#tabOf(top?.href ?? "/");
		this.active.value = tab;
		this.stacks.value = new Map([
			...tabs.map((name) => [name, [] as readonly Entry[]] as const),
			[tab, before.filter(({ href }) => this.#tabOf(href) === tab)],
		]);
		// A link went straight to a page inside the tab. Its first page goes under it.
		const first = this.stacks.peek().get(tab)?.[0];
		if (top && !(first && this.#tabAt(first.url) === tab)) void this.#addFirst(tab);
		return () => {
			this.#tabs = [];
			const top = this.#top;
			this.active.value = "";
			this.stacks.value = new Map([["", top ? [top] : []]]);
		};
	}

	async #addFirst(tab: string): Promise<void> {
		const result = await this.loader.load(this.resolve(tab));
		const stack = this.stacks.peek().get(tab);
		if (!stack || "redirect" in result) return;
		if (stack[0] && this.#tabAt(stack[0].url) === tab) return;
		this.#setStack(tab, [new Entry(result.page), ...stack]);
	}

	/** Opens a tab where the user left it. A second tap goes back to its first screen. */
	async openTab(tab: string): Promise<void> {
		const stack = this.stacks.peek().get(tab) ?? [];
		if (!stack.length) return this.goto(tab, {}, "link");
		if (this.active.peek() === tab) this.#setStack(tab, stack.slice(0, 1));
		else this.active.value = tab;
	}
}

let current: Router | undefined;

export function createRouter(manifest: Manifest): Router {
	current = new Router(manifest);
	remote?.connect(current);
	return current;
}

export function getRouter(): Router {
	if (!current) throw new Error("The app has not started, so there is no page to leave yet");
	return current;
}
