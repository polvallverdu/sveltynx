/**
 * `URL` and `URLSearchParams` for the main thread's engine, which has neither. They follow the
 * standard for the addresses apps use. Host names outside ASCII stay as written.
 */
const PORTS: Record<string, string> = {
	"http:": "80",
	"https:": "443",
	"ws:": "80",
	"wss:": "443",
};
const PARTS = /^([a-z][a-z\d+\-.]*:)?(?:(\/\/)([^/?#]*))?([^?#]*)(\?[^#]*)?(#[\s\S]*)?$/i;

const encode = (text: string, keep: RegExp) =>
	text.replace(/[\s\S]/gu, (char) => {
		if (keep.test(char)) return char;
		try {
			return char === "'" ? "%27" : encodeURIComponent(char);
		} catch {
			return "%EF%BF%BD";
		}
	});
const PATH = /[\w\-.~!$&'()*+,;=:@/%[\]|^]/;
const QUERY = /[\w\-.~!$&()*+,;=:@/?%[\]|^`{}\\]/;
const HASH = /[\w\-.~!$&'()*+,;=:@/?%#[\]|^{}\\]/;

function removeDots(path: string): string {
	const output: string[] = [];
	const segments = path.split("/");
	segments.forEach((segment, index) => {
		const isLast = index === segments.length - 1;
		const plain = segment.replace(/%2e/gi, ".");
		if (plain === "..") {
			if (output.length > 1) output.pop();
			if (isLast) output.push("");
		} else if (plain === ".") {
			if (isLast) output.push("");
		} else {
			output.push(segment);
		}
	});
	return output.join("/");
}

export class URL {
	protocol = "";
	username = "";
	password = "";
	hostname = "";
	port = "";
	#pathname = "";
	#search = "";
	#hash = "";
	readonly searchParams: URLSearchParams;

	constructor(url: string | URL, base?: string | URL) {
		const text = String(url)
			.trim()
			.replace(/[\t\n\r]/g, "");
		const [, protocol, slashes, authority, path = "", search = "", hash = ""] = PARTS.exec(
			text,
		) as unknown as (string | undefined)[];
		if (protocol && (slashes || !(protocol.toLowerCase() in PORTS) || base === undefined)) {
			this.protocol = protocol.toLowerCase();
			const special = this.protocol in PORTS;
			if (special && !slashes) throw new TypeError(`Invalid URL: ${text}`);
			this.#setAuthority(authority ?? "", text);
			this.#opaque = !slashes;
			this.#setPath(special ? path || "/" : path);
			this.#search = encode(search, QUERY);
		} else {
			if (base === undefined) throw new TypeError(`Invalid URL: ${text}`);
			const from = new URL(base);
			this.protocol = from.protocol;
			if (slashes) {
				this.#setAuthority(authority ?? "", text);
				this.#setPath(path || "/");
				this.#search = encode(search, QUERY);
			} else {
				const { username, password, hostname, port } = from;
				Object.assign(this, { username, password, hostname, port });
				if (path) {
					const folder = from.pathname.slice(0, from.pathname.lastIndexOf("/") + 1) || "/";
					this.#setPath(path.startsWith("/") ? path : folder + path);
					this.#search = encode(search, QUERY);
				} else {
					this.#pathname = from.pathname;
					this.#search = search ? encode(search, QUERY) : from.search;
				}
			}
		}
		if (this.#search === "?") this.#search = "";
		this.hash = hash;
		this.searchParams = new URLSearchParams(this.#search);
		onChange.set(this.searchParams, (query) => {
			this.#search = query && `?${query}`;
		});
	}

	#opaque = false;

	#setAuthority(authority: string, text: string): void {
		const at = authority.lastIndexOf("@");
		const [username = "", ...password] = at < 0 ? [] : authority.slice(0, at).split(":");
		this.username = username;
		this.password = password.join(":");
		const [, host = "", port = ""] =
			/^(\[[^\]]*\]|[^:]*)(?::(\d*))?$/.exec(authority.slice(at + 1)) ?? [];
		const special = this.protocol in PORTS;
		if ((special && !host) || (authority && !host && port) || /[\s<>^|%\\]/.test(host)) {
			throw new TypeError(`Invalid URL: ${text}`);
		}
		this.hostname = special ? host.toLowerCase() : host;
		this.port = port === PORTS[this.protocol] ? "" : port && String(Number(port));
	}

	#setPath(path: string): void {
		const special = this.protocol in PORTS;
		const clean = encode(special ? path.replace(/\\/g, "/") : path, PATH);
		this.#pathname = this.#opaque ? clean : removeDots(clean);
	}

	get pathname(): string {
		return this.#pathname;
	}
	set pathname(path: string) {
		const clean = path.replace(/\?/g, "%3F").replace(/#/g, "%23");
		this.#setPath(clean.startsWith("/") || this.#opaque ? clean : `/${clean}`);
	}
	get search(): string {
		return this.#search;
	}
	set search(search: string) {
		const query = search.replace(/^\?/, "").replace(/#/g, "%23");
		this.#search = query && `?${encode(query, QUERY)}`;
		replaceAll(this.searchParams, query);
	}
	get hash(): string {
		return this.#hash;
	}
	set hash(hash: string) {
		const name = hash.replace(/^#/, "");
		this.#hash = name && `#${encode(name, HASH)}`;
	}
	get host(): string {
		return this.hostname + (this.port && `:${this.port}`);
	}
	set host(host: string) {
		const [hostname = "", port = ""] = host.split(":");
		this.hostname = hostname;
		this.port = port === PORTS[this.protocol] ? "" : port;
	}
	get origin(): string {
		return this.protocol in PORTS ? `${this.protocol}//${this.host}` : "null";
	}
	get href(): string {
		const login = this.username + (this.password && `:${this.password}`);
		const authority = this.#opaque ? "" : `//${login && `${login}@`}${this.host}`;
		return this.protocol + authority + this.#pathname + this.#search + this.#hash;
	}
	toString(): string {
		return this.href;
	}
	toJSON(): string {
		return this.href;
	}
	static canParse(url: string | URL, base?: string | URL): boolean {
		return URL.parse(url, base) !== null;
	}
	static parse(url: string | URL, base?: string | URL): URL | null {
		try {
			return new URL(url, base);
		} catch {
			return null;
		}
	}
}

const encodeValue = (text: string) =>
	encodeURIComponent(
		text.replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, "�"),
	)
		.replace(/%20/g, "+")
		.replace(/[!'()~]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
const decodeValue = (text: string) => {
	const spaced = text.replace(/\+/g, " ");
	try {
		return decodeURIComponent(spaced);
	} catch {
		return spaced;
	}
};

/** What an address does when its parameters change. */
const onChange = new WeakMap<URLSearchParams, (query: string) => void>();
let replaceAll: (params: URLSearchParams, query: string) => void;

export class URLSearchParams {
	#list: [string, string][] = [];

	static {
		replaceAll = (params, query) => {
			params.#list = params.#parse(query);
		};
	}

	constructor(init: string | Iterable<readonly [string, string]> | Record<string, string> = "") {
		if (typeof init === "string") this.#list = this.#parse(init.replace(/^\?/, ""));
		else if (Symbol.iterator in init) {
			for (const [name, value] of init as Iterable<readonly [string, string]>) {
				this.#list.push([String(name), String(value)]);
			}
		} else {
			this.#list = Object.entries(init).map(([name, value]) => [name, String(value)]);
		}
	}

	#parse(query: string): [string, string][] {
		return query
			.split("&")
			.filter(Boolean)
			.map((pair) => {
				const at = pair.indexOf("=");
				const name = at < 0 ? pair : pair.slice(0, at);
				return [decodeValue(name), decodeValue(at < 0 ? "" : pair.slice(at + 1))];
			});
	}
	#changed(): void {
		onChange.get(this)?.(this.toString());
	}

	get size(): number {
		return this.#list.length;
	}
	append(name: string, value: string): void {
		this.#list.push([String(name), String(value)]);
		this.#changed();
	}
	delete(name: string, value?: string): void {
		this.#list = this.#list.filter(
			([key, current]) => key !== name || (value !== undefined && current !== value),
		);
		this.#changed();
	}
	get(name: string): string | null {
		return this.#list.find(([key]) => key === name)?.[1] ?? null;
	}
	getAll(name: string): string[] {
		return this.#list.filter(([key]) => key === name).map(([, value]) => value);
	}
	has(name: string, value?: string): boolean {
		return this.#list.some(
			([key, current]) => key === name && (value === undefined || current === value),
		);
	}
	set(name: string, value: string): void {
		const first = this.#list.find(([key]) => key === name);
		if (!first) {
			this.append(name, value);
			return;
		}
		first[1] = String(value);
		this.#list = this.#list.filter((pair) => pair === first || pair[0] !== name);
		this.#changed();
	}
	sort(): void {
		this.#list.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
		this.#changed();
	}
	forEach(visit: (value: string, name: string, params: URLSearchParams) => void): void {
		for (const [name, value] of this.#list) visit(value, name, this);
	}
	*entries(): IterableIterator<[string, string]> {
		for (const [name, value] of this.#list) yield [name, value];
	}
	*keys(): IterableIterator<string> {
		for (const [name] of this.#list) yield name;
	}
	*values(): IterableIterator<string> {
		for (const [, value] of this.#list) yield value;
	}
	[Symbol.iterator](): IterableIterator<[string, string]> {
		return this.entries();
	}
	toString(): string {
		return this.#list
			.map(([name, value]) => `${encodeValue(name)}=${encodeValue(value)}`)
			.join("&");
	}
}
