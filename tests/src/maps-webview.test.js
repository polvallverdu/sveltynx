// The maps and web views of the native modules' example on a website.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import path from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { launch } from "./browser.js";

const PORT = 5197;
const example = fileURLToPath(new URL("../../examples/native", import.meta.url));
let server;
let browser;

// OpenFreeMap's style, as a plain one of our own, so the test needs no network.
const STYLE = {
	version: 8,
	sources: {},
	layers: [{ id: "land", type: "background", paint: { "background-color": "#e5e7eb" } }],
};

before(async () => {
	server = spawn(process.execPath, [path.join(example, "build")], {
		env: { ...process.env, PORT, ORIGIN: `http://localhost:${PORT}` },
		stdio: ["ignore", "pipe", "inherit"],
	});
	await new Promise((resolve, reject) => {
		server.stdout.once("data", resolve);
		server.once("exit", () => reject(new Error("The server did not start")));
	});
	browser = await launch(["--enable-unsafe-swiftshader"]);
});
after(async () => {
	await browser?.close();
	server?.kill();
});

async function open(route) {
	const context = await browser.newContext({ viewport: { width: 390, height: 900 } });
	const page = await context.newPage();
	const log = [];
	const hosts = new Set();
	await page.route("https://tiles.openfreemap.org/**", (request) =>
		request.fulfill({ json: STYLE }),
	);
	page.on("pageerror", (error) => log.push(`broken ${error.message}`));
	page.on("console", (message) => log.push(message.text()));
	page.on("request", (request) => hosts.add(new URL(request.url()).host || "here"));
	await page.goto(`http://localhost:${PORT}/${route}`);
	const until = async (pattern, time = 30_000) => {
		for (const end = Date.now() + time; Date.now() < end; await page.waitForTimeout(50)) {
			const found = log.find((line) => pattern.test(line));
			if (found) return found;
		}
		throw new Error(`No ${pattern} in\n${log.join("\n")}`);
	};
	return { context, page, log, hosts, until };
}

test("the web view's checks hold in a browser", async () => {
	const { context, log, until } = await open("web-view");
	assert.match(await until(/CHECK DONE/), / 0 failed/, log.join("\n"));
	assert.deepEqual(
		log.filter((line) => line.startsWith("broken")),
		[],
	);
	await context.close();
});

test("the map's checks hold in a browser, and MapLibre loads only with the map", async () => {
	const { context, log, until, hosts } = await open("maps");
	assert.match(await until(/CHECK DONE/), / 0 failed/, log.join("\n"));
	hosts.delete("here");
	assert.deepEqual([...hosts].sort(), [`localhost:${PORT}`, "tiles.openfreemap.org"]);
	await context.close();
});
