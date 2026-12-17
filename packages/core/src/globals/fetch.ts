import { type Base64, call } from "../bridge.js";
import { fromBase64, toBase64 } from "../bytes.js";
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
	| string
	| URLSearchParams
	| FormData
	| FormDataFile
	| ArrayBufferView
	| ArrayBuffer
	| null
	| undefined;

/** Text, and files that native code reads while it sends them. */
class Parts {
	constructor(readonly list: (string | { file: string })[]) {}
}
/** Bytes from the other thread, which are read when the app asks for them. */
class Bytes {
	constructor(readonly base64: string) {}
}
/** What a body is kept as. */
type Content = string | Uint8Array<ArrayBuffer> | Bytes | Parts;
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

/** The body as it is kept, and the type a browser would send with it. */
function read(body: Body): { content?: Content; type?: string } {
	if (body === null || body === undefined) return {};
	if (typeof body === "string") return { content: body, type: "text/plain;charset=UTF-8" };
	if (body instanceof URLSearchParams) {
		return {
			content: body.toString(),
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
		return { content: parts.length ? new Parts([...parts, text]) : text, type };
	}
	if (isFile(body)) {
		return { content: new Parts([{ file: body.uri }]), ...(body.type && { type: body.type }) };
	}
	// Copied, as the app may change its own after this.
	if (body instanceof ArrayBuffer) return { content: new Uint8Array(body.slice(0)) };
	if (ArrayBuffer.isView(body)) {
		return {
			content: new Uint8Array(
				body.buffer,
				body.byteOffset,
				body.byteLength,
			).slice() as Uint8Array<ArrayBuffer>,
		};
	}
	throw new TypeError("This body cannot be sent from the phone yet. Use text or FormData");
}

class WithBody {
	bodyUsed = false;
	readonly headers: Headers;
	#content: Content | undefined;

	constructor(body: Body | Content, headers?: HeadersInit) {
		this.headers = new Headers(headers);
		const isKept = body instanceof Parts || body instanceof Bytes;
		const { content, type }: ReturnType<typeof read> = isKept ? { content: body } : read(body);
		this.#content = content;
		if (type && !this.headers.has("content-type")) this.headers.set("content-type", type);
	}
	/** Marks the body as read. */
	#take(): string | Uint8Array<ArrayBuffer> {
		const content = this.#content;
		if (content instanceof Parts) {
			throw new TypeError("A body with files can be sent, but not read");
		}
		if (this.bodyUsed) throw new TypeError("The body was already read");
		this.bodyUsed = content !== undefined;
		return content instanceof Bytes ? fromBase64(content.base64) : (content ?? "");
	}
	async text(): Promise<string> {
		const content = this.#take();
		if (typeof content !== "string") return new TextDecoder().decode(content);
		// The mark some editors put first. Browsers take it away too.
		return content.charCodeAt(0) === 0xfeff ? content.slice(1) : content;
	}
	async json(): Promise<unknown> {
		return JSON.parse(await this.text());
	}
	async arrayBuffer(): Promise<ArrayBuffer> {
		return (await this.bytes()).buffer;
	}
	async bytes(): Promise<Uint8Array<ArrayBuffer>> {
		const content = this.#take();
		return typeof content === "string"
			? (new TextEncoder().encode(content) as Uint8Array<ArrayBuffer>)
			: content;
	}
	async formData(): Promise<FormData> {
		const data = new FormData();
		for (const [name, value] of new URLSearchParams(await this.text())) data.append(name, value);
		return data;
	}
	/** The body, for copying. */
	protected get source(): Content | undefined {
		if (this.bodyUsed) throw new TypeError("The body was already read");
		return this.#content;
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
		// Both platforms would call it a form otherwise.
		if (source !== undefined && !this.headers.has("content-type")) {
			headers.push(["content-type", "application/octet-stream"]);
		}
		let body: string | Base64 | undefined;
		if (source instanceof Parts) body = JSON.stringify(source.list);
		else if (source instanceof Uint8Array) body = { base64: toBase64(source) };
		// The engine ends a text at its first zero character.
		else if (typeof source === "string" && source.includes("\0"))
			body = { base64: toBase64(new TextEncoder().encode(source)) };
		else body = source;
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
		body?: Body | Content,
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
	const isEmpty = [204, 205, 304].includes(rest.status);
	const content = typeof body === "string" ? body : new Bytes(body.base64);
	return new Response(isEmpty ? null : content, rest, { url, redirected: url !== request.url });
}
