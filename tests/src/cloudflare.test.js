// An app for Cloudflare Workers: in development, where a request must not find a package that Vite did
// not prepare, and as the Worker that a build makes, in Cloudflare's own runtime. It needs no account.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { stripVTControlCharacters } from "node:util";
import { packed, run } from "./packed.js";

const folder = fs.mkdtempSync(path.join(os.tmpdir(), "sveltynx-cloudflare-"));
// Nothing here may reach the account of whoever runs this.
process.env.CLOUDFLARE_API_TOKEN = "none";
let app;
let server;

const write = (file, text) => {
	fs.mkdirSync(path.dirname(path.join(app, file)), { recursive: true });
	fs.writeFileSync(path.join(app, file), text);
};

before(() => {
	app = packed(folder)("app", "--template", "minimal");
	run(app, "bun", "add", "-d", "@sveltejs/adapter-cloudflare@^10.1.0", "cf@^1.4.0");
	const config = fs.readFileSync(path.join(app, "vite.config.js"), "utf8");
	write(
		"vite.config.js",
		config
			.replace("adapter-node", "adapter-cloudflare")
			.replace("adapter()", "adapter(), experimental: { remoteFunctions: true }"),
	);
	write(
		"cloudflare.config.ts",
		`import { bindings, defineConfig } from "cf/config";

export default defineConfig({
	worker: {
		name: "app",
		compatibilityDate: "2026-12-01",
		env: { FILES: bindings.r2({ name: "files" }) },
	},
});
`,
	);
	write(
		"src/routes/files/+page.server.ts",
		`import { env } from "cloudflare:workers";

export const load = async () => ({ text: (await (await env.FILES.get("a"))?.text()) ?? "nothing" });
export const actions = {
	default: async ({ request }) => {
		await env.FILES.put("a", String((await request.formData()).get("text")));
	},
};
`,
	);
	// Only running the file tells what `names` is, so the phone's build asks SvelteKit.
	write(
		"src/routes/files/files.remote.ts",
		`import { query } from "$app/server";
import { env } from "cloudflare:workers";

const guarded = (get) => query(async () => get());
export const names = guarded(async () => (await env.FILES.list()).objects.map(({ key }) => key));
`,
	);
	write(
		"src/routes/files/+page.svelte",
		`<script lang="ts">
	import { ScrollView, Text, View } from '@sveltynx/kit/components';
	import { names } from './files.remote.ts';
	let { data } = $props();
	const all = names();
</script>

<View>
	<ScrollView><Text>The file has {data.text}. {all.current?.length}</Text></ScrollView>
	<form method="POST"><input name="text" /></form>
</View>
`,
	);
});
after(async () => {
	await stop();
	fs.rmSync(folder, { recursive: true, force: true });
});

/** Runs a command of the app until `stop`, and gives what it writes. */
function start(...command) {
	const child = spawn(process.execPath, command, {
		cwd: app,
		detached: true,
		stdio: ["ignore", "pipe", "pipe"],
	});
	server = child;
	const said = { text: "" };
	for (const stream of [child.stdout, child.stderr]) {
		stream.on("data", (chunk) => {
			said.text += chunk;
		});
	}
	return said;
}

async function stop() {
	const child = server;
	server = undefined;
	if (!child || child.exitCode !== null) return;
	const gone = new Promise((resolve) => child.once("exit", resolve));
	process.kill(-child.pid, "SIGTERM");
	await gone;
}

async function until(said, pattern) {
	for (let tries = 0; tries < 600; tries++) {
		const found = pattern.exec(stripVTControlCharacters(said.text));
		if (found) return found;
		await new Promise((resolve) => setTimeout(resolve, 100));
	}
	throw new Error(`${pattern} did not come:\n${said.text}`);
}

const freePort = () =>
	new Promise((resolve) => {
		const socket = net.createServer().listen(0, () => {
			const { port } = socket.address();
			socket.close(() => resolve(port));
		});
	});

async function keepsAFile(url, said) {
	const first = await fetch(`${url}/files`);
	assert.equal(first.status, 200, said.text);
	assert.match(await first.text(), /The file has nothing/);
	const body = new FormData();
	body.set("text", "hello");
	const sent = await fetch(`${url}/files`, {
		method: "POST",
		body,
		headers: { origin: url, accept: "text/html" },
	});
	assert.equal(sent.status, 200, said.text);
	assert.match(await sent.text(), /The file has hello/);
}

test("sveltynx dev answers the first request, with the bindings of cloudflare.config.ts", async () => {
	const said = start("node_modules/@sveltynx/cli/bin.js", "dev", "--localhost");
	// The phone's build is done too, which asks SvelteKit about the remote file.
	await until(said, /ready {3}built/);
	const [, port] = await until(said, /Local:.*?localhost:\D*(\d+)/);
	await keepsAFile(`http://localhost:${port}`, said);
	await stop();
});

test("the built Worker does the same, and nothing of it is in the phone's bundle", async () => {
	const prepared = path.join(app, "node_modules/.vite/deps_ssr");
	for (const old of [path.join(app, ".cloudflare/state"), prepared]) {
		fs.rmSync(old, { recursive: true, force: true });
	}
	run(app, "bun", "run", "build");
	const bundle = fs.readFileSync(path.join(app, ".sveltynx/bundle/main.lynx.bundle"));
	assert.ok(bundle.includes("/names"));
	assert.ok(!bundle.includes("cloudflare:workers"));
	// To ask about the remote file must not touch what a running `sveltynx dev` has there.
	assert.ok(!fs.existsSync(prepared));
	assert.ok(!fs.readdirSync(path.join(app, ".sveltynx")).some((name) => name.startsWith("vite-")));

	const port = await freePort();
	const said = start("node_modules/vite/bin/vite.js", "preview", "--port", String(port));
	await until(said, /Local:/);
	await keepsAFile(`http://localhost:${port}`, said);
});
