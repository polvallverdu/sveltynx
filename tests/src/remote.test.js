// SvelteKit's remote functions and `await` in components, in the native modules' example: as a
// website, and what the phone's bundle asks the same server for.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import path from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { launch } from "./browser.js";

const PORT = 5193;
const url = `http://localhost:${PORT}`;
const example = fileURLToPath(new URL("../../examples/native", import.meta.url));
let server;
let browser;

before(async () => {
	server = spawn(process.execPath, [path.join(example, "build")], {
		env: { ...process.env, PORT, ORIGIN: url },
		stdio: ["ignore", "pipe", "inherit"],
	});
	await new Promise((resolve, reject) => {
		server.stdout.once("data", resolve);
		server.once("exit", () => reject(new Error("The server did not start")));
	});
	browser = await launch();
});
after(async () => {
	await browser?.close();
	server?.kill();
});

for (const route of ["async", "remote"]) {
	test(`the checks of /${route} hold in a browser`, async () => {
		const page = await browser.newPage({ viewport: { width: 390, height: 900 } });
		const log = [];
		page.on("pageerror", (error) => log.push(`broken ${error.message}`));
		page.on("console", (message) => log.push(message.text()));
		await page.goto(`${url}/${route}`);
		const end = Date.now() + 30_000;
		while (!log.some((line) => line.startsWith("CHECK DONE")) && Date.now() < end) {
			await page.waitForTimeout(50);
		}
		assert.match(log.join("\n"), /CHECK DONE .* 0 failed/);
		assert.deepEqual(
			log.filter((line) => line.startsWith("broken")),
			[],
		);
		await page.close();
	});
}

/** The name that SvelteKit gives a file. */
async function hashOf(file) {
	const kit = path.join(example, "node_modules/@sveltejs/kit/src/utils/hash.js");
	return (await import(kit)).hash(file);
}

const bundle = () =>
	fs.readFileSync(path.join(example, ".sveltynx/bundle/main.lynx.bundle"), "latin1");

test("the phone's bundle asks for functions by the names the server has", async () => {
	const ids = [...new Set(bundle().match(/[a-z0-9]{4,8}\/(?=getItems|addItem|start\b)[A-Za-z]+/g))];
	const items = ids.find((id) => id.endsWith("/getItems"));
	const hash = items?.split("/")[0];
	assert.ok(hash, "the bundle has no name for getItems");
	const ask = (name, init) => fetch(`${url}/_app/remote/${hash}/${name}`, init);

	const answer = await (await ask("getItems")).json();
	assert.equal(answer.type, "result");
	// One that the server keeps for old apps, which nothing in this app calls.
	const kept = await fetch(
		`${url}/_app/remote/${await hashOf("src/lib/old.remote.ts")}/getGreeting`,
	);
	assert.match(await kept.text(), /Hello to an old app/);
	// One that it does not have any more.
	assert.equal((await ask("getThings")).status, 404);

	// The phone says that it comes from the server's own address. Without that SvelteKit refuses it.
	const command = (headers) =>
		ask("start", {
			method: "POST",
			headers: { "content-type": "application/json", ...headers },
			body: '{"payload":"","refreshes":[]}',
		});
	assert.equal((await command({ origin: url })).status, 200);
	assert.equal((await command({ origin: "https://elsewhere.example" })).status, 403);
	assert.equal((await command({})).status, 403);
});

test("nothing of a remote file but the names of its functions is in what the phone gets", () => {
	const folder = path.join(example, ".sveltynx/bundle");
	const files = fs
		.readdirSync(folder, { recursive: true, withFileTypes: true })
		.filter((entry) => entry.isFile())
		.map((entry) => path.join(entry.parentPath, entry.name));
	assert.ok(files.length);
	for (const file of files) {
		const content = fs.readFileSync(file, "latin1");
		// The secret that the file imports, and words of its own code.
		for (const word of ["shop-secret-7f3a", "getRequestEvent", "createHash", "node:crypto"]) {
			assert.ok(!content.includes(word), `${file} has ${word}`);
		}
	}
});

test("the build reads from the code what SvelteKit finds out by running it", async () => {
	const dist = new URL("../../packages/build/dist/", import.meta.url);
	const { askSvelteKit } = await import(new URL("remote.js", dist));
	const { readKinds } = await import(new URL("remote-loader.js", dist));
	const file = path.join(example, "src/routes/remote/shop.remote.ts");
	const code = stripTypeScriptTypes(fs.readFileSync(file, "utf8"));
	const sorted = (kinds) => [...kinds].sort(([a], [b]) => (a < b ? -1 : 1));
	assert.deepEqual(sorted(readKinds(code)), sorted(await askSvelteKit(example, file)));
});

test("the development server answers a phone, though no browser opened a page", async () => {
	const vite = path.join(example, "node_modules/vite/bin/vite.js");
	const dev = spawn(process.execPath, [vite, "dev", "--port", "5192", "--strictPort"], {
		cwd: example,
		stdio: ["ignore", "pipe", "inherit"],
	});
	try {
		await new Promise((resolve, reject) => {
			dev.stdout.on("data", (text) => String(text).includes("5192") && resolve());
			dev.once("exit", () => reject(new Error("The server did not start")));
		});
		const hash = await hashOf("src/routes/remote/shop.remote.ts");
		const answer = await fetch(`http://localhost:5192/_app/remote/${hash}/getItems`);
		assert.equal((await answer.json()).type, "result");
	} finally {
		dev.kill();
	}
});
