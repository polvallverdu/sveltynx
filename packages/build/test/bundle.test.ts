import { afterAll, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

/** An app in this package, so that it finds the packages of this repository. */
const root = fs.mkdtempSync(path.join(import.meta.dir, ".tmp-"));
afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

const FILES = {
	"package.json": '{ "type": "module" }',
	"src/main.ts": `
		const scope = globalThis as Record<string, unknown>;
		scope.isBlob = ("text" as unknown) instanceof Blob;
		scope.kind = typeof Blob;
		scope.load = () => import("./lazy.ts");`,
	"src/lazy.ts": 'export const word: string = "loaded"; (globalThis as any).hasRun = true;',
	"build.js": `
		import { createRspeedy } from ${JSON.stringify(import.meta.resolve("@lynx-js/rspeedy"))};
		import { sveltynx } from "../../dist/index.js";
		const { tools } = JSON.parse(process.argv[2]);
		const rspeedy = await createRspeedy({
			cwd: import.meta.dirname,
			rspeedyConfig: {
				source: { entry: { main: "./src/main.ts" } },
				environments: { lynx: {} },
				plugins: [sveltynx()],
				tools,
			},
		});
		await rspeedy.build();`,
};
for (const [name, text] of Object.entries(FILES)) {
	fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
	fs.writeFileSync(path.join(root, name), text);
}

/** Builds the app, and says which files are in its folder. */
function build(tools: object = {}): string[] {
	fs.rmSync(path.join(root, "dist"), { recursive: true, force: true });
	// Rspeedy then also writes the scripts that are in the bundle.
	const env = { ...process.env, NODE_ENV: "production", DEBUG: "rspeedy" };
	execFileSync("node", ["build.js", JSON.stringify({ tools })], { cwd: root, env, stdio: "pipe" });
	return fs.readdirSync(path.join(root, "dist"), { recursive: true }) as string[];
}

test("import() loads from the app's own bundle, when it is asked to", async () => {
	expect(build().filter((file) => file.includes("lazy"))).toEqual([]);
	const script = fs.readFileSync(path.join(root, "dist/.rspeedy/main/main-thread.js"), "utf8");
	const phone = vm.createContext({ console });
	vm.runInContext(script, phone);
	expect([phone.isBlob, phone.kind, phone.hasRun]).toEqual([false, "undefined", undefined]);
	expect((await phone.load()).word).toBe("loaded");
	expect(phone.hasRun).toBe(true);
}, 30_000);

test("an app can still ask for bundles of their own", () => {
	const parser = { javascript: { dynamicImportMode: "lazy" } };
	const files = build({ rspack: { module: { parser } } });
	expect(files.some((file) => /^lazy-bundle\/.*\.bundle$/.test(file))).toBe(true);
}, 30_000);
