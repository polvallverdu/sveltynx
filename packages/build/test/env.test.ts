import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/** In Node, which runs the build. */
function write(code: string, env = {}) {
	const source = fs.mkdtempSync(path.join(os.tmpdir(), "sveltynx-env-"));
	try {
		fs.writeFileSync(path.join(source, "env.js"), code);
		const ours = path.resolve(import.meta.dir, "../src/env.ts");
		const script = `import { writePublicEnv } from ${JSON.stringify(ours)};
			console.log(await writePublicEnv(${JSON.stringify(source)}));`;
		const { stdout, stderr } = spawnSync("node", ["--input-type=module", "-e", script], {
			encoding: "utf8",
			env: { ...process.env, ...env },
		});
		return stdout.trim() || stderr;
	} finally {
		fs.rmSync(source, { recursive: true });
	}
}

test("the phone gets the public variables and no others", () => {
	const code = "export const variables = { SHOP: { public: true }, SECRET: {} };";
	expect(write(code, { SHOP: "tea", SECRET: "x" })).toBe('export const SHOP = "tea";');
});

test("src/env.ts can ask SvelteKit whether the app is being built", () => {
	const code = `import { building } from "$app/env";
		export const variables = { SECRET: { schema: building }, IS: { public: true, schema: {
			"~standard": { validate: () => ({ value: building }) } } } };`;
	expect(write(code)).toBe("export const IS = true;");
});
