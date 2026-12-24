// Run by `askSvelteKit` in remote.ts: prints what a `*.remote.ts` exports.
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

interface Vite {
	createServer(config: object): Promise<{
		environments: { ssr: { runner: { import(file: string): Promise<Record<string, unknown>> } } };
	}>;
}

const [, , root = "", file = ""] = process.argv;
const entry = createRequire(path.join(root, "package.json")).resolve("vite");
const { createServer } = (await import(pathToFileURL(entry).href)) as Vite;
// With Vite's usual folder this would write over the packages that `sveltynx dev` prepared for the website,
// and another file that is asked about at the same time would do so here.
const cacheDir = path.join(root, `.sveltynx/vite-${process.pid}`);
process.on("exit", () => fs.rmSync(cacheDir, { recursive: true, force: true }));
const server = await createServer({
	root,
	cacheDir,
	logLevel: "error",
	appType: "custom",
	server: { middlewareMode: true, hmr: false, ws: false, watch: null },
	optimizeDeps: { noDiscovery: true },
});
const module = await server.environments.ssr.runner.import(file);
const kinds = Object.entries(module).flatMap(([name, value]) => {
	const kind = (value as { __?: { type?: string } } | undefined)?.__?.type;
	return kind ? [[name, kind]] : [];
});
process.stdout.write(`\nsveltynx:kinds ${JSON.stringify(kinds)}\n`, () => process.exit(0));
