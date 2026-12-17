import { nativeModule } from "../module.js";
import { DOMException } from "./dom-exception.js";
import { addHandlers, CloseEvent, Event, EventTarget, MessageEvent } from "./event.js";
import { fetchBase } from "./fetch.js";
import { TextEncoder } from "./text.js";
import { URL } from "./url.js";

type News = { id: number } & (
	| { type: "open"; protocol: string; extensions: string }
	| { type: "message"; data: string | Uint8Array<ArrayBuffer> }
	| { type: "closing" }
	| { type: "close"; code: number; reason: string }
	| { type: "fail"; message: string }
);

const native = nativeModule("WebSocket");
/** Those that are not closed, so that one which nobody holds still gets its messages. */
const sockets = new Map<number, (news: News) => void>();
let lastId = 0;
let isListening = false;

const CONNECTING = 0;
const OPEN = 1;
const CLOSING = 2;
const CLOSED = 3;

const TOKEN = /^[!#$%&'*+\-.^_`|~\w]+$/;
const sizeOf = (text: string) => new TextEncoder().encode(text).length;

function addressOf(url: string | URL): string {
	let address: URL;
	try {
		address = new URL(url, fetchBase());
	} catch {
		throw new DOMException(`"${url}" is not an address`, "SyntaxError");
	}
	if (address.protocol === "http:") address.protocol = "ws:";
	if (address.protocol === "https:") address.protocol = "wss:";
	if (address.protocol !== "ws:" && address.protocol !== "wss:") {
		throw new DOMException(
			`A WebSocket's address starts with ws: or wss:, not ${url}`,
			"SyntaxError",
		);
	}
	address.hash = "";
	return address.href;
}

/**
 * The standard one. There is no `Blob` on the phone, so bytes come as an `ArrayBuffer` and
 * `binaryType` starts as `"arraybuffer"`. Its third argument is React Native's: `{ headers }`.
 */
export class WebSocket extends EventTarget {
	static readonly CONNECTING = CONNECTING;
	static readonly OPEN = OPEN;
	static readonly CLOSING = CLOSING;
	static readonly CLOSED = CLOSED;
	readonly CONNECTING = CONNECTING;
	readonly OPEN = OPEN;
	readonly CLOSING = CLOSING;
	readonly CLOSED = CLOSED;

	readonly url: string;
	declare onopen: ((event: Event) => unknown) | null;
	declare onmessage: ((event: MessageEvent) => unknown) | null;
	declare onerror: ((event: Event) => unknown) | null;
	declare onclose: ((event: CloseEvent) => unknown) | null;

	readonly #id = ++lastId;
	readonly #wanted: string[];
	#state = CONNECTING;
	#protocol = "";
	#extensions = "";
	/** What was sent after the end, which the standard counts as waiting. */
	#unsent = 0;

	constructor(
		url: string | URL,
		protocols: string | string[] = [],
		options: { headers?: Record<string, string> } = {},
	) {
		super();
		this.url = addressOf(url);
		this.#wanted = (Array.isArray(protocols) ? protocols : [protocols]).map(String);
		for (const [index, protocol] of this.#wanted.entries()) {
			if (!TOKEN.test(protocol) || this.#wanted.indexOf(protocol) !== index) {
				throw new DOMException(`The protocol "${protocol}" is wrong or twice there`, "SyntaxError");
			}
		}
		if (!isListening) {
			native.on<News>("event", (news) => sockets.get(news.id)?.(news));
			isListening = true;
		}
		native.call("open", this.#id, this.url, this.#wanted, options?.headers ?? {});
		sockets.set(this.#id, (news) => this.#hear(news));
	}

	#hear(news: News): void {
		if (news.type === "open") {
			if (this.#state !== CONNECTING) return;
			const { protocol, extensions } = news;
			// The server has to take one of those it was offered, if there were any.
			if (this.#wanted.length ? !this.#wanted.includes(protocol) : protocol) {
				native.call("cancel", this.#id);
				this.#fail(`The server chose the protocol "${protocol}"`);
				return;
			}
			this.#protocol = protocol;
			this.#extensions = extensions;
			this.#state = OPEN;
			this.dispatchEvent(new Event("open"));
		} else if (news.type === "message") {
			if (this.#state !== OPEN) return;
			const data = typeof news.data === "string" ? news.data : news.data.buffer;
			this.dispatchEvent(new MessageEvent("message", { data, origin: new URL(this.url).origin }));
		} else if (news.type === "closing") {
			if (this.#state === OPEN) this.#state = CLOSING;
		} else if (news.type === "close") {
			this.#end({ code: news.code, reason: news.reason, wasClean: true });
		} else this.#fail(news.message);
	}
	#fail(message: string): void {
		if (this.#state === CLOSED) return;
		this.#state = CLOSED;
		// A browser does not say what happened. React Native does, in `message`.
		this.dispatchEvent(Object.assign(new Event("error"), { message }));
		this.#end({ code: 1006, reason: "", wasClean: false });
	}
	#end(how: { code: number; reason: string; wasClean: boolean }): void {
		if (!sockets.delete(this.#id)) return;
		this.#state = CLOSED;
		this.dispatchEvent(new CloseEvent("close", how));
	}

	get readyState(): number {
		return this.#state;
	}
	get protocol(): string {
		return this.#protocol;
	}
	get extensions(): string {
		return this.#extensions;
	}
	/** The bytes that have not left the phone yet. More than 16 MB at once closes the socket. */
	get bufferedAmount(): number {
		const waiting = this.#state === CLOSED ? 0 : native.call<number>("waiting", this.#id);
		return waiting + this.#unsent;
	}
	get binaryType(): "arraybuffer" {
		return "arraybuffer";
	}
	set binaryType(type: string) {
		if (type === "blob") {
			throw new DOMException('The phone has no Blob. Use "arraybuffer"', "NotSupportedError");
		}
	}

	send(data: string | ArrayBuffer | ArrayBufferView): void {
		if (this.#state === CONNECTING) {
			throw new DOMException("The WebSocket is not open yet", "InvalidStateError");
		}
		const message =
			data instanceof ArrayBuffer
				? new Uint8Array(data)
				: ArrayBuffer.isView(data)
					? new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
					: String(data);
		if (this.#state === OPEN) native.call("send", this.#id, message);
		else this.#unsent += typeof message === "string" ? sizeOf(message) : message.length;
	}

	close(code?: number, reason = ""): void {
		if (code !== undefined && code !== 1000 && !(code >= 3000 && code <= 4999)) {
			throw new DOMException(
				`An app can close with 1000, or 3000 to 4999, not ${code}`,
				"InvalidAccessError",
			);
		}
		if (sizeOf(reason) > 123) {
			throw new DOMException("The reason is longer than 123 bytes", "SyntaxError");
		}
		if (this.#state >= CLOSING) return;
		if (this.#state === CONNECTING) native.call("cancel", this.#id);
		else native.call("close", this.#id, code ?? 1000, reason);
		this.#state = CLOSING;
	}
}
addHandlers(WebSocket.prototype, ["open", "message", "error", "close"]);
