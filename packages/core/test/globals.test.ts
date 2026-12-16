import { expect, test } from "bun:test";
import { atob, btoa } from "../src/globals/base64.js";
import { Headers, Request, Response } from "../src/globals/fetch.js";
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
