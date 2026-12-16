import { call } from "../bridge.js";
import type { AbortSignal } from "./abort.js";
import { FormData, type FormDataFile, isFile } from "./form-data.js";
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

type Body =
	string | URLSearchParams | FormData | FormDataFile | Uint8Array | ArrayBuffer | null | undefined;

/** Text, and files that native code reads while it sends them. */
class Parts {
	constructor(readonly list: (string | { file: string })[]) {}
}
/** Marks a body that is a list of parts, for `Http.kt` and `Http.swift`. */
const PARTS = "x-sveltynx-parts";

/** As browsers write a name in a form's body. */
const quote = (name: string) => `"${name.replace(/\r\n|\r|\n/g, "%0D%0A").replace(/"/g, "%22")}"`;

function fileName({ uri, name }: FormDataFile): string {
	if (name) return name;
	const last =
		uri
			.replace(/[?#].*$/, "")
			.split("/")
			.pop() || "file";
	try {
		return decodeURIComponent(last);
	} catch {
		return last;
	}
}

/** The body as text or as parts, and the type a browser would send with it. */
function read(body: Body): { text?: string; parts?: Parts; type?: string } {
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
		const type = `multipart/form-data; boundary=${boundary}`;
		const parts: Parts["list"] = [];
		let text = "";
		for (const [name, value] of body) {
			text += `--${boundary}\r\nContent-Disposition: form-data; name=${quote(name)}`;
			if (typeof value === "string") text += `\r\n\r\n${value}`;
			else {
				const mime = (value.type || "application/octet-stream").replace(/[\r\n]/g, "");
				text += `; filename=${quote(fileName(value))}\r\nContent-Type: ${mime}\r\n\r\n`;
				parts.push(text, { file: value.uri });
				text = "";
			}
			text += "\r\n";
		}
		text += `--${boundary}--\r\n`;
		return parts.length ? { parts: new Parts([...parts, text]), type } : { text, type };
	}
	if (isFile(body)) {
		return { parts: new Parts([{ file: body.uri }]), ...(body.type && { type: body.type }) };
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
	#parts: Parts | undefined;

	constructor(body: Body | Parts, headers?: HeadersInit) {
		this.headers = new Headers(headers);
		const { text, parts, type } = body instanceof Parts ? { parts: body } : read(body);
		this.#text = text;
		this.#parts = parts;
		if (type && !this.headers.has("content-type")) this.headers.set("content-type", type);
	}
	async text(): Promise<string> {
		if (this.#parts) throw new TypeError("A body with files can be sent, but not read");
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
	/** The body, for copying. */
	protected get source(): string | Parts | undefined {
		if (this.bodyUsed) throw new TypeError("The body was already read");
		return this.#parts ?? this.#text;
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
export const fetchBase = (): string | undefined => base;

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
		const headers = [...this.headers];
		// As a browser does. SvelteKit refuses a form that does not say where it comes from.
		if (base && !["GET", "HEAD"].includes(this.method) && !this.headers.has("origin")) {
			headers.push(["origin", new URL(base).origin]);
		}
		const { source } = this;
		const body = source instanceof Parts ? JSON.stringify(source.list) : source;
		if (source instanceof Parts) headers.push([PARTS, "1"]);
		return { url: this.url, method: this.method, headers, ...(body === undefined ? {} : { body }) };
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
		body?: Body | Parts,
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
