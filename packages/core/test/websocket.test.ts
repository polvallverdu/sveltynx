import { beforeEach, expect, test } from "bun:test";
import type { CloseEvent, Event, MessageEvent } from "../src/globals/event.js";

/** A stand-in for `WebSocketModule` and `WebCryptoModule`, behind the bridge of `module.ts`. */
const calls: unknown[][] = [];
let deliver: ((batch: unknown[]) => void) | undefined;
Object.assign(globalThis, {
	lynx: {
		module: () => ({
			invoke(way: string, module: unknown, method: string, args: unknown[], done: unknown) {
				if (way === "wait") deliver = module as typeof deliver;
				if (way === "has") return true;
				if (way === "call") {
					calls.push([method, ...args]);
					if (method === "waiting") return { value: 5 };
					if (method === "random") {
						return { value: { $bytes: btoa("\x07".repeat(args[0] as number)) }, bytes: true };
					}
				}
				if (way === "start") {
					calls.push([method, ...args]);
					(done as (answer: unknown) => void)({ value: { $bytes: "AQI=" }, bytes: true });
				}
				return { value: null };
			},
		}),
	},
});
const { WebSocket } = await import("../src/globals/websocket.js");
const { crypto } = await import("../src/globals/crypto.js");
const { setFetchBase } = await import("../src/globals/fetch.js");

const tell = (id: unknown, type: string, data: object = {}) =>
	deliver?.([{ name: "WebSocket.event", data: { value: { id, type, ...data } } }]);

function open(protocols?: string | string[]) {
	const socket = new WebSocket("ws://host/x", protocols);
	const id = calls.at(-1)?.[1];
	const heard: unknown[] = [];
	socket.onopen = () => heard.push("open");
	socket.onmessage = ({ data }: MessageEvent) => heard.push(data);
	socket.onerror = (event: Event) => heard.push((event as Event & { message: string }).message);
	socket.onclose = ({ code, reason, wasClean }: CloseEvent) => heard.push([code, reason, wasClean]);
	return { socket, id, heard };
}
const nameOf = (body: () => unknown) => {
	try {
		body();
	} catch (error) {
		return (error as Error).name;
	}
};

beforeEach(() => {
	calls.length = 0;
});

test("WebSocket reads its address and protocols as the standard says", () => {
	setFetchBase("https://app.test/posts/");
	expect(new WebSocket("../live?x#hash").url).toBe("wss://app.test/live?x");
	expect(new WebSocket("http://a.test").url).toBe("ws://a.test/");
	for (const address of ["mailto:a@b.c", "ws://", "ftp://a"]) {
		expect(nameOf(() => new WebSocket(address))).toBe("SyntaxError");
	}
	for (const protocols of ["", "a b", ["a", "a"]]) {
		expect(nameOf(() => new WebSocket("ws://a", protocols))).toBe("SyntaxError");
	}
	calls.length = 0;
	new WebSocket("ws://a", ["one", "two"], { headers: { authorization: "me" } });
	expect(calls[0]?.slice(2)).toEqual(["ws://a/", ["one", "two"], { authorization: "me" }]);
});

test("WebSocket goes through its states", () => {
	const { socket, id, heard } = open("chat");
	expect([socket.readyState, nameOf(() => socket.send("x"))]).toEqual([0, "InvalidStateError"]);
	tell(id, "open", { protocol: "chat", extensions: "" });
	expect([socket.readyState, socket.protocol, socket.bufferedAmount]).toEqual([1, "chat", 5]);
	tell(id, "message", { data: "hello" });
	calls.length = 0;
	socket.send("text");
	socket.send(new Uint16Array([1, 2, 3]).subarray(1));
	expect(calls).toEqual([
		["send", id, "text"],
		["send", id, { $bytes: "AgADAA==" }],
	]);
	expect(nameOf(() => socket.close(1001))).toBe("InvalidAccessError");
	expect(nameOf(() => socket.close(1000, "é".repeat(62)))).toBe("SyntaxError");
	socket.close(4000, "bye");
	expect([socket.readyState, calls.at(-1)]).toEqual([2, ["close", id, 4000, "bye"]]);
	tell(id, "message", { data: "late" });
	tell(id, "close", { code: 4000, reason: "bye" });
	socket.close();
	socket.send("né");
	expect([socket.readyState, socket.bufferedAmount]).toEqual([3, 3]);
	expect(heard).toEqual(["open", "hello", [4000, "bye", true]]);
});

test("WebSocket fails with an error and 1006", () => {
	const refused = open();
	tell(refused.id, "fail", { message: "refused" });
	expect([refused.heard, refused.socket.readyState]).toEqual([["refused", [1006, "", false]], 3]);

	const other = open("chat");
	tell(other.id, "open", { protocol: "", extensions: "" });
	tell(other.id, "fail", { message: "canceled" });
	expect(calls.at(-1)).toEqual(["cancel", other.id]);
	expect(other.heard).toEqual(['The server chose the protocol ""', [1006, "", false]]);

	const given = open();
	given.socket.close();
	expect([given.socket.readyState, calls.at(-1)]).toEqual([2, ["cancel", given.id]]);
	tell(given.id, "open", { protocol: "", extensions: "" });
	tell(given.id, "fail", { message: "canceled" });
	expect(given.heard).toEqual(["canceled", [1006, "", false]]);
});

test("crypto fills every kind of integer array, and only its own part", async () => {
	const all = new Uint8Array(8);
	expect(crypto.getRandomValues(new Uint16Array(all.buffer, 2, 2))[0]).toBe(0x0707);
	expect([...all]).toEqual([0, 0, 7, 7, 7, 7, 0, 0]);
	expect(nameOf(() => crypto.getRandomValues(new Float32Array(1)))).toBe("TypeMismatchError");
	expect(nameOf(() => crypto.getRandomValues(new Uint8Array(65537)))).toBe("QuotaExceededError");
	calls.length = 0;
	const hash = await crypto.subtle.digest({ name: "sha-256" }, all.buffer);
	expect([hash.byteLength, calls[0]?.[1]]).toEqual([2, "SHA-256"]);
	expect(crypto.subtle.digest("MD5", all)).rejects.toThrow(/not one of/);
	const { sign } = crypto.subtle as unknown as { sign(): Promise<void> };
	expect(sign()).rejects.toThrow(/does not work on the phone/);
});
