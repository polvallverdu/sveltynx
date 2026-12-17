import { expect, test } from "bun:test";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const take = (root: string) =>
	new Promise<string>((resolve) => {
		const script = `import { takePorts } from ${JSON.stringify(path.join(import.meta.dir, "../src/ports.ts"))};
console.log(JSON.stringify(await takePorts(${JSON.stringify(root)})));
await new Promise((r) => setTimeout(r, 1500));`;
		const child = spawn(process.execPath, ["-e", script]);
		let out = "";
		child.stdout.on("data", (chunk) => {
			out += chunk;
		});
		child.on("exit", () => resolve(out.trim()));
	});

test("projects started at the same time get different ports", async () => {
	const roots = [0, 1, 2].map(() => fs.mkdtempSync(path.join(os.tmpdir(), "sveltynx-ports-")));
	const ports = (await Promise.all(roots.map(take))).map((out) => JSON.parse(out));
	expect(new Set(ports.map(({ native }) => native)).size).toBe(3);
	expect(new Set(ports.map(({ web }) => web)).size).toBe(3);
	for (const root of roots) fs.rmSync(root, { recursive: true });
});
