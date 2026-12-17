import { expect, test } from "bun:test";
import { AbortController, AbortSignal } from "../src/globals/abort.js";
import { atob, btoa } from "../src/globals/base64.js";
import { addHandlers, Event, EventTarget } from "../src/globals/event.js";
import { Headers, Request, Response, setFetchBase } from "../src/globals/fetch.js";
import { FormData } from "../src/globals/form-data.js";
import { structuredClone } from "../src/globals/structured-clone.js";
import { TextDecoder, TextEncoder } from "../src/globals/text.js";
import { URL, URLSearchParams } from "../src/globals/url.js";

// Bun has the real ones, so they say what is right.
const Real = globalThis;
const PROPERTIES = [
	"href",
	"origin",
	"protocol",
	"username",
	"password",
	"host",
	"hostname",
	"port",
	"pathname",
	"search",
	"hash",
] as const;

const ADDRESSES: [string, string?][] = [
	["https://example.com"],
	["https://example.com:443/a/../b/./c?x=1#y"],
	["HTTP://User:Pa%20ss@Example.COM:8080/A b/ü?q=ä b&c=%20#h ash"],
	["/posts/1?x=1", "http://localhost:5173/a/b?z"],
	["posts/1", "http://localhost:5173/a/b?z"],
	["../up", "http://localhost/a/b/c"],
	["..", "http://localhost/a/b/c"],
	["./", "http://localhost/a/b/c"],
	["?only=query", "http://localhost/a/b?z#h"],
	["#only", "http://localhost/a/b?z#h"],
	["", "http://localhost/a/b?z#h"],
	["//other.com/x", "https://localhost/a"],
	["?/login", "http://localhost/sign-in"],
	["mailto:a@b.com?subject=hi"],
	["my-app://posts/1?x=2"],
	["tel:+34123"],
	["a:"],
	["http://[::1]:3000/x"],
	["http://localhost/a//b"],
	["http://localhost/%2e%2e/x"],
	["http://localhost/it's?it's"],
	["http://localhost/\\a\\b"],
];

test("URL reads addresses as a browser does", () => {
	for (const [address, base] of ADDRESSES) {
		const ours = new URL(address, base);
		const real = new Real.URL(address, base);
		for (const property of PROPERTIES) {
			expect([address, base, property, ours[property]]).toEqual([
				address,
				base,
				property,
				real[property],
			]);
		}
	}
});

test("URL refuses what a browser refuses", () => {
	for (const address of ["", "/a", "http://", "http://a b/", "nothing"]) {
		expect(() => new Real.URL(address)).toThrow();
		expect(() => new URL(address)).toThrow(TypeError);
		expect(URL.canParse(address)).toBe(false);
	}
});

test("URL and its search parameters follow each other", () => {
	for (const Class of [URL, Real.URL]) {
		const url = new Class("http://localhost/a?x=1&x=2&y=a%20b+c");
		expect(url.searchParams.getAll("x")).toEqual(["1", "2"]);
		expect(url.searchParams.get("y")).toBe("a b c");
		url.searchParams.set("x", "é&=");
		url.searchParams.append("z", "'()~*");
		expect(url.search).toBe("?x=%C3%A9%26%3D&y=a+b+c&z=%27%28%29%7E*");
		url.search = "?new=1";
		expect(url.searchParams.get("new")).toBe("1");
		url.searchParams.delete("new");
		url.pathname = "b c";
		url.hash = "top";
		expect(url.href).toBe("http://localhost/b%20c#top");
	}
});

test("URLSearchParams takes every kind of start", () => {
	for (const Class of [URLSearchParams, Real.URLSearchParams]) {
		expect(new Class({ a: "1", b: "2" }).toString()).toBe("a=1&b=2");
		expect(
			new Class([
				["b", "1"],
				["a", "2"],
			]).toString(),
		).toBe("b=1&a=2");
		expect([...new Class("?a&b=%zz&=c")]).toEqual([
			["a", ""],
			["b", "%zz"],
			["", "c"],
		]);
		expect(new Class("a=1").size).toBe(1);
	}
});

test("text and base64 match the real ones", () => {
	for (const text of ["", "hi", "ñandú", "日本語", "👩‍👩‍👧 ok", "\u0000\u007f\u0080߿ࠀ￿"]) {
		const bytes = new Real.TextEncoder().encode(text);
		expect([...new TextEncoder().encode(text)]).toEqual([...bytes]);
		for (const room of [0, 1, 2, 3, 5, 7, 40]) {
			const [mine, real] = [new Uint8Array(room), new Uint8Array(room)];
			expect(new TextEncoder().encodeInto(text, mine)).toEqual(
				new Real.TextEncoder().encodeInto(text, real),
			);
			expect(mine).toEqual(real);
		}
		expect(new TextDecoder().decode(bytes)).toBe(text);
	}
	for (const text of ["", "a", "ab", "abc", "abcd", "\xff\x00\x80"]) {
		expect(btoa(text)).toBe(Real.btoa(text));
		expect(atob(Real.btoa(text))).toBe(text);
	}
	expect(() => btoa("日")).toThrow();
	expect(new TextDecoder().decode(new Uint8Array([0xe2, 0x28, 0xa1]))).toContain("�");
});

test("headers ignore case and join repeats", () => {
	const headers = new Headers({ "Content-Type": "a/b" });
	headers.append("X", "1");
	headers.append("x", "2");
	expect(headers.get("content-type")).toBe("a/b");
	expect([...headers]).toEqual([
		["content-type", "a/b"],
		["x", "1, 2"],
	]);
});

test("a form's fields become the body a server reads", async () => {
	const data = new FormData();
	data.append("name", "a & b");
	data.append("name", "ñ");
	const ours = new Request("http://localhost/", { method: "post", body: data });
	const real = new Real.Request("http://localhost/", {
		method: "POST",
		headers: { "content-type": ours.headers.get("content-type") as string },
		body: await ours.text(),
	});
	expect((await real.formData()).getAll("name")).toEqual(["a & b", "ñ"]);
	const encoded = new Request("http://localhost/", {
		method: "POST",
		body: new URLSearchParams(data),
	});
	expect(encoded.headers.get("content-type")).toContain("application/x-www-form-urlencoded");
	expect(await encoded.text()).toBe("name=a+%26+b&name=%C3%B1");
});

test("a file in a form stays on the disk until native code sends it", async () => {
	const data = new FormData();
	data.append("name", "Ana");
	data.append("photo", { uri: "file:///a/my%20cat.jpg", type: "image/jpeg" });
	data.append("photo", { uri: "content://b/2", name: 'say "hi"\n.bin' }, "c.bin");
	data.append("photo", { uri: "content://b/3", name: 'say "hi"\n.bin' });
	data.append("not a file", { uri: "https://example.com/a.png" });
	expect(data.get("photo")).toEqual({ uri: "file:///a/my%20cat.jpg", type: "image/jpeg" });

	const request = new Request(new Request("http://localhost/", { method: "post", body: data }));
	await expect(request.text()).rejects.toThrow("not read");
	const call = request.toCall();
	expect(Object.fromEntries(call.headers)["x-sveltynx-parts"]).toBe("1");
	const parts = JSON.parse(call.body as string) as (string | { file: string })[];
	const body = parts.map((part) => (typeof part === "string" ? part : `<${part.file}>`)).join("");
	const real = await new Real.Request("http://localhost/", {
		method: "POST",
		headers: { "content-type": request.headers.get("content-type") as string },
		body,
	}).formData();
	expect(real.get("name")).toBe("Ana");
	expect(real.get("not a file")).toBe("[object Object]");
	const files = real.getAll("photo") as unknown as File[];
	expect(files.map((file) => [file.name, file.type])).toEqual([
		["my cat.jpg", "image/jpeg"],
		["c.bin", "application/octet-stream"],
		["say %22hi%22%0D%0A.bin", "application/octet-stream"],
	]);
	expect(await Promise.all(files.map((file) => file.text()))).toEqual([
		"<file:///a/my%20cat.jpg>",
		"<content://b/2>",
		"<content://b/3>",
	]);
});

test("a file can be a whole body", () => {
	const file = { uri: "file:///a/b.pdf", type: "application/pdf" };
	const request = new Request("http://localhost/", { method: "PUT", body: file });
	expect(request.headers.get("content-type")).toBe("application/pdf");
	expect(request.toCall().body).toBe('[{"file":"file:///a/b.pdf"}]');
});

test("what changes something says which app it comes from", () => {
	setFetchBase("https://app.example/start");
	const headers = (method: string, own = {}) =>
		Object.fromEntries(new Request("/a", { method, headers: own }).toCall().headers);
	expect(headers("POST").origin).toBe("https://app.example");
	expect(headers("POST", { Origin: "https://b.example" }).origin).toBe("https://b.example");
	expect(headers("GET").origin).toBeUndefined();
	setFetchBase("");
});

test("a response is read once, and copied before that", async () => {
	const response = Response.json({ a: 1 }, { status: 201 });
	const copy = response.clone();
	expect(response.ok).toBe(true);
	expect(await response.json()).toEqual({ a: 1 });
	expect(response.text()).rejects.toThrow("already read");
	expect(await copy.text()).toBe('{"a":1}');
});

test("structuredClone copies loops and built-in types", () => {
	const source = {
		date: new Date(5),
		map: new Map([["a", new Set([1])]]),
		list: [1, { b: 2 }],
		self: null as unknown,
	};
	source.self = source;
	const copy = structuredClone(source);
	expect(copy).not.toBe(source);
	expect(copy.self).toBe(copy);
	expect(copy.map.get("a")).toEqual(new Set([1]));
	expect(copy.date.getTime()).toBe(5);
	expect(() => structuredClone(() => {})).toThrow();
});

test("TextDecoder reads broken and cut bytes as a browser does", () => {
	const samples = [
		[0xef, 0xbb, 0xbf, 0x61],
		[0xc0, 0x80, 0x61],
		[0xed, 0xa0, 0x80],
		[0xe2, 0x82],
		[0xf0, 0x9f, 0x94, 0x91, 0x80],
		[0xf4, 0x90, 0x80, 0x80],
		[0xe2, 0x28, 0xa1],
	];
	for (const sample of samples) {
		const bytes = new Uint8Array(sample);
		expect(new TextDecoder().decode(bytes)).toBe(new Real.TextDecoder().decode(bytes));
		for (let cut = 0; cut <= bytes.length; cut++) {
			const [ours, real] = [new TextDecoder(), new Real.TextDecoder()];
			const pieces = [bytes.subarray(0, cut), bytes.subarray(cut)];
			const read = (decoder: { decode(bytes?: Uint8Array, options?: object): string }) =>
				pieces.map((piece) => decoder.decode(piece, { stream: true })).join("|") + decoder.decode();
			expect([sample, cut, read(ours)]).toEqual([sample, cut, read(real)]);
		}
	}
	expect(() => new TextDecoder("utf-8", { fatal: true }).decode(new Uint8Array([255]))).toThrow();
	const long = "é🔑a".repeat(5000);
	expect(new TextDecoder().decode(new TextEncoder().encode(long))).toBe(long);
});

test("EventTarget calls its listeners as a browser does", () => {
	for (const scope of [Real, { EventTarget, Event }] as (typeof globalThis)[]) {
		const heard: string[] = [];
		const target = new scope.EventTarget();
		const twice = () => heard.push("twice");
		target.addEventListener("x", twice);
		target.addEventListener("x", twice);
		target.addEventListener("x", twice, true);
		target.addEventListener("x", () => heard.push("once"), { once: true });
		const object = {
			handleEvent: (event: globalThis.Event) => heard.push(String(event.target === target)),
		};
		target.addEventListener("x", object);
		const gone = () => heard.push("gone");
		target.addEventListener("x", (event) => {
			target.removeEventListener("x", gone);
			event.preventDefault();
		});
		target.addEventListener("x", gone);
		const event = new scope.Event("x", { cancelable: true });
		expect(target.dispatchEvent(event)).toBe(false);
		target.addEventListener("x", (event) => event.stopImmediatePropagation());
		target.addEventListener("x", () => heard.push("stopped"));
		expect(target.dispatchEvent(new scope.Event("x"))).toBe(true);
		expect(heard.sort()).toEqual(["once", "true", "true", "twice", "twice", "twice", "twice"]);
		expect([event.currentTarget, event.target === target]).toEqual([null, true]);
	}
});

test("a handler such as onabort is one of the listeners", () => {
	const { signal } = new AbortController();
	const heard: string[] = [];
	signal.addEventListener("abort", () => heard.push("a"));
	signal.onabort = () => heard.push("wrong");
	signal.addEventListener("abort", () => heard.push("c"));
	signal.onabort = () => heard.push("b");
	signal.abort();
	expect(heard).toEqual(["a", "b", "c"]);
	signal.onabort = null;
	expect(signal.onabort).toBeNull();
	expect(signal.reason).toMatchObject({ name: "AbortError", code: 20 });

	const target = new EventTarget() as EventTarget & { onx: unknown };
	addHandlers(target, ["x"]);
	const controller = new AbortController();
	target.addEventListener("x", () => heard.push("d"), { signal: controller.signal });
	controller.abort();
	target.addEventListener("x", () => heard.push("e"), { signal: AbortSignal.abort() });
	target.dispatchEvent(new Event("x"));
	expect(heard).toHaveLength(3);
});

test("bytes stay bytes", async () => {
	const all = Uint8Array.from({ length: 256 }, (_, at) => at);
	expect(await new Response(all).bytes()).toEqual(all);
	expect(new Uint8Array(await new Response(all.buffer).arrayBuffer())).toEqual(all);
	expect(await new Response(all.subarray(10, 20)).bytes()).toEqual(all.slice(10, 20));
	expect(await new Response(new Uint16Array([1, 2])).bytes()).toEqual(
		await new Real.Response(new Uint16Array([1, 2])).bytes(),
	);
	expect(await new Response(all).text()).toBe(await new Real.Response(all).text());
	// As browsers and Node do. Bun keeps the mark.
	expect(await new Response("\ufeffé").text()).toBe("é");
	expect(await new Response("﻿é").bytes()).toEqual(await new Real.Response("﻿é").bytes());

	const request = new Request("https://example.com", { method: "POST", body: all });
	expect(request.headers.has("content-type")).toBe(false);
	expect(request.clone().toCall().body).toEqual({ base64: Buffer.from(all).toString("base64") });
	const body = (text: string) =>
		new Request("https://example.com", { method: "POST", body: text }).toCall().body;
	expect([body("a"), body("a\0b")]).toEqual(["a", { base64: btoa("a\0b") }]);

	const changed = new Uint8Array([1]);
	const response = new Response(changed);
	changed[0] = 2;
	expect(await response.clone().bytes()).toEqual(new Uint8Array([1]));
	expect(await response.bytes()).toEqual(new Uint8Array([1]));
	expect(response.bytes()).rejects.toThrow("already read");
});
