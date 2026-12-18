import { expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { codeFrame, DevServer } from "../src/dev-server.ts";

test("the lines around an error are shown, with a mark under its column", () => {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "sveltynx-frame-"));
	fs.mkdirSync(path.join(root, "src"));
	fs.writeFileSync(path.join(root, "src/a.svelte"), "one\ntwo\n\tthree(x)\nfour\nfive\nsix\n");
	const frame = codeFrame(root, { file: "src/a.svelte", line: 3, column: 7 });
	expect(frame).toBe(
		[
			"src/a.svelte:3:7",
			"  1 | one",
			"  2 | two",
			"> 3 |   three(x)",
			"    |        ^",
			"  4 | four",
			"  5 | five",
		].join("\n"),
	);
	expect(codeFrame(root, { file: "src/missing.svelte", line: 1, column: 1 })).toBe("");
	fs.rmSync(root, { recursive: true });
});

test("the manifest answers what the project gave", async () => {
	const server = new DevServer(
		"/",
		() => undefined,
		() => ({ id: "com.example.app", web: 5174 }),
	);
	let status = 0;
	let body = "";
	const response = {
		writeHead: (code: number) => {
			status = code;
		},
		end: (text: string) => {
			body = text;
		},
	};
	await server.middleware({ url: "/__sveltynx/manifest" } as never, response as never, () => {
		throw new Error("not handled");
	});
	expect(status).toBe(200);
	expect(JSON.parse(body)).toEqual({ id: "com.example.app", web: 5174 });
});
