import { call } from "../bridge.js";
import type { AbortSignal } from "./abort.js";
import { FormData } from "./form-data.js";
import { TextDecoder, TextEncoder } from "./text.js";
import { URL, URLSearchParams } from "./url.js";

type HeadersInit = Headers | Iterable<readonly [string, string]> | Record<string, string>;

export class Headers {
	#values = new Map<string, string>();

	constructor(init?: HeadersInit) {
		if (!init) return;
		const entries = Symbol.iterator in init ? init : Object.entries(init);
		for (const [name, value] of entries as Iterable<readonly [string, string]>) {
			this.append(name, value);
		}
	}
	append(name: string, value: string): void {
		const current = this.get(name);
		this.set(name, current === null ? value : `${current}, ${value}`);
	}
	delete(name: string): void {
		this.#values.delete(name.toLowerCase());
	}
	get(name: string): string | null {
		return this.#values.get(name.toLowerCase()) ?? null;
	}
	has(name: string): boolean {
		return this.#values.has(name.toLowerCase());
	}
	set(name: string, value: string): void {
		this.#values.set(name.toLowerCase(), String(value).trim());
	}
	getSetCookie(): string[] {
		return [];
	}
	forEach(visit: (value: string, name: string, headers: Headers) => void): void {
		for (const [name, value] of this) visit(value, name, this);
	}
	entries(): IterableIterator<[string, string]> {
		return [...this.#values].sort(([a], [b]) => (a < b ? -1 : 1))[Symbol.iterator]();
	}
	keys(): IterableIterator<string> {
		return [...this].map(([name]) => name)[Symbol.iterator]();
	}
	values(): IterableIterator<string> {
		return [...this].map(([, value]) => value)[Symbol.iterator]();
	}
	[Symbol.iterator](): IterableIterator<[string, string]> {
		return this.entries();
	}
}

type Body = string | URLSearchParams | FormData | Uint8Array | ArrayBuffer | null | undefined;

/** The body as text, and the type a browser would send with it. */
function read(body: Body): { text?: string; type?: string } {
	if (body === null || body === undefined) return {};
	if (typeof body === "string") return { text: body, type: "text/plain;charset=UTF-8" };
	if (body instanceof URLSearchParams) {
		return {
			text: body.toString(),
			type: "application/x-www-form-urlencoded;charset=UTF-8",
		};
	}
	if (body instanceof FormData) {
		const boundary = `----sveltynx${Math.random().toString(36).slice(2)}`;
		const text = [...body]
			.map(
				([name, value]) =>
					`--${boundary}\r\nContent-Disposition: form-data; name="${name.replace(/"/g, "%22")}"\r\n\r\n${value}\r\n`,
			)
			.join("");
		return {
			text: `${text}--${boundary}--\r\n`,
			type: `multipart/form-data; boundary=${boundary}`,
		};
	}
	if (body instanceof Uint8Array || body instanceof ArrayBuffer) {
		return { text: new TextDecoder().decode(body) };
	}
	throw new TypeError("This body cannot be sent from the phone yet. Use text or FormData");
}

class WithBody {
	bodyUsed = false;
	readonly headers: Headers;
	#text: string | undefined;

	constructor(body: Body, headers?: HeadersInit) {
		this.headers = new Headers(headers);
		const { text, type } = read(body);
		this.#text = text;
		if (type && !this.headers.has("content-type")) this.headers.set("content-type", type);
	}
	async text(): Promise<string> {
		if (this.bodyUsed) throw new TypeError("The body was already read");
		this.bodyUsed = this.#text !== undefined;
		return this.#text ?? "";
	}
	async json(): Promise<unknown> {
		return JSON.parse(await this.text());
	}
	async arrayBuffer(): Promise<ArrayBuffer> {
		return new TextEncoder().encode(await this.text()).buffer as ArrayBuffer;
	}
	async bytes(): Promise<Uint8Array> {
		return new TextEncoder().encode(await this.text());
	}
	async formData(): Promise<FormData> {
		const data = new FormData();
		for (const [name, value] of new URLSearchParams(await this.text())) data.append(name, value);
		return data;
	}
	/** The text, for copying. */
	protected get source(): string | undefined {
		if (this.bodyUsed) throw new TypeError("The body was already read");
		return this.#text;
	}
}

export interface RequestInit {
	method?: string;
	headers?: HeadersInit;
	body?: Body;
	signal?: AbortSignal | null;
	[option: string]: unknown;
}

/** Where relative addresses lead: the app's own server. The router sets it. */
let base: string | undefined;
export function setFetchBase(url: string): void {
	base = url || undefined;
}

export class Request extends WithBody {
	readonly url: string;
	readonly method: string;
	readonly signal: AbortSignal | null;

	constructor(input: string | URL | Request, init: RequestInit = {}) {
		const from = input instanceof Request ? input : undefined;
		super(init.body ?? from?.source, init.headers ?? from?.headers);
		this.url = from ? from.url : new URL(input as string | URL, base).href;
		this.method = (init.method ?? from?.method ?? "GET").toUpperCase();
		this.signal = init.signal ?? from?.signal ?? null;
	}
	clone(): Request {
		return new Request(this);
	}
	/** @internal */
	toCall() {
		return {
			url: this.url,
			method: this.method,
			headers: [...this.headers],
			...(this.source === undefined ? {} : { body: this.source }),
		};
	}
}

export class Response extends WithBody {
	readonly status: number;
	readonly statusText: string;
	readonly url: string;
	readonly redirected: boolean;
	readonly type = "basic";
	/** Bodies arrive whole, so there is nothing to stream. */
	readonly body = null;

	constructor(
		body?: Body,
		init: { status?: number; statusText?: string; headers?: HeadersInit } = {},
		source: { url?: string; redirected?: boolean } = {},
	) {
		super(body, init.headers);
		this.status = init.status ?? 200;
		this.statusText = init.statusText ?? "";
		this.url = source.url ?? "";
		this.redirected = source.redirected ?? false;
	}
	get ok(): boolean {
		return this.status >= 200 && this.status < 300;
	}
	clone(): Response {
		return new Response(this.source, this, this);
	}
	static json(data: unknown, init: { status?: number; headers?: HeadersInit } = {}): Response {
		const headers = new Headers(init.headers);
		if (!headers.has("content-type")) headers.set("content-type", "application/json");
		return new Response(JSON.stringify(data), { ...init, headers });
	}
	static error(): Response {
		return new Response(null, { status: 0 });
	}
}

/** The server could not be reached, as opposed to an answer that says something went wrong. */
export class NetworkError extends TypeError {}

export async function fetch(input: string | URL | Request, init?: RequestInit): Promise<Response> {
	const request = new Request(input, init);
	const { signal } = request;
	signal?.throwIfAborted();
	const answer = call("fetch", request.toCall()).catch((error: Error) => {
		throw new NetworkError(error.message);
	});
	const aborted = signal
		? new Promise<never>((_, reject) => {
				signal.addEventListener("abort", () => reject(signal.reason));
			})
		: undefined;
	const { body, url, ...rest } = await (aborted ? Promise.race([answer, aborted]) : answer);
	const text = [204, 205, 304].includes(rest.status) ? null : body;
	return new Response(text, rest, { url, redirected: url !== request.url });
}
