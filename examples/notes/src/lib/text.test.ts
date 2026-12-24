import { expect, test } from "bun:test";
import { glance, parse, picturesIn, plain, write } from "./text.ts";

const id = "00000000-0000-4000-8000-000000000001";
const body = `For Saturday\n\n- [ ] Bread\n- [x] Milk\n- [ ] \n![1600x1200](/pictures/${id})\nand a line\n- a dash`;

test("a text comes back from its blocks as it was", () => {
	for (const text of [
		"",
		"\n",
		"a",
		"a\n\nb\n",
		"- [ ]",
		body,
		"- [ ] a\n\n- [x] b",
		"- [y] no\n![](x)",
	]) {
		expect(write(parse(text))).toBe(text === "- [ ]" ? "- [ ] " : text);
	}
	expect(parse(body).map((block) => block.kind)).toEqual([
		"text",
		"check",
		"check",
		"check",
		"picture",
		"text",
	]);
	expect(picturesIn(`${body}\n${body}`)).toEqual([id]);
	// Only pictures of the app are pictures.
	expect(picturesIn("![1x1](https://example.com/a.png)\n![1x1](/pictures/../x)")).toEqual([]);
});

test("a list shows what is left to do", () => {
	expect(glance({ title: "Shopping", body })).toEqual({
		title: "Shopping",
		preview: "For Saturday · Bread · and a line · - a dash",
		picture: id,
		done: 1,
		checks: 3,
	});
	expect(glance({ title: " ", body: "\nFirst\nSecond" })).toMatchObject({
		title: "First",
		preview: "Second",
	});
	expect(glance({ title: "", body: "" })).toMatchObject({ title: "", preview: "" });
});

test("a shared text has nothing that only the app understands", () => {
	expect(plain({ title: "Shopping", body: "- [ ] Bread\n- [x] Milk" })).toBe(
		"Shopping\n\n☐ Bread\n☑ Milk",
	);
	expect(plain({ title: "", body: `![1x1](/pictures/${id})` })).toBe("");
});
