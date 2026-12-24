// The hiking journal as a website, from the Worker that its build made, in Cloudflare's own runtime:
// what somebody finds who opens it for the first time, and a hike that is published and taken down.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { launch, launchPersistent } from "./browser.js";

const example = fileURLToPath(new URL("../../examples/trails", import.meta.url));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), "sveltynx-trails-"));
let server;
let browser;
let url;

const freePort = () =>
	new Promise((resolve) => {
		const socket = net.createServer().listen(0, () => {
			const { port } = socket.address();
			socket.close(() => resolve(port));
		});
	});

before(async () => {
	const port = await freePort();
	url = `http://localhost:${port}`;
	server = spawn(
		process.execPath,
		[path.join(example, "node_modules/vite/bin/vite.js"), "preview", "--port", String(port)],
		// Nothing here may reach the account of whoever runs this.
		{ cwd: example, env: { ...process.env, CLOUDFLARE_API_TOKEN: "none" }, stdio: "ignore" },
	);
	for (let tries = 0; tries < 100; tries++) {
		if (await fetch(`${url}/_app/version.json`).catch(() => undefined)) break;
		await new Promise((resolve) => setTimeout(resolve, 200));
	}
	browser = await launch();
});
after(async () => {
	await browser?.close();
	server?.kill();
	fs.rmSync(profile, { recursive: true, force: true });
});

/** Collects what goes wrong in a page, such as what its content policy stops. */
function watch(page) {
	const wrong = [];
	page.on("pageerror", (error) => wrong.push(error.message));
	page.on("console", (message) => {
		if (/Content Security Policy|Hydration/i.test(message.text())) wrong.push(message.text());
	});
	return wrong;
}
const button = (page, name) => page.getByText(name, { exact: true });
const send = (page, name) => page.locator("button[type=submit]", { hasText: name }).click();

// A network has 20 hikes a day, and the server remembers those of the last run.
const run = Math.floor(Math.random() * 2 ** 16);
const network = (last) => `10.${run >> 8}.${run & 255}.${last}`;

/** Sends what a browser asks this server for from another address. */
const comesFrom = (context, address) =>
	context.route(`${url}/**`, (route) =>
		route.continue({ headers: { ...route.request().headers(), "cf-connecting-ip": address } }),
	);

/** A form as the app sends it, without the app. */
async function post(where, fields, address) {
	const body = new FormData();
	for (const [name, value] of Object.entries(fields)) body.set(name, value);
	const response = await fetch(url + where, {
		method: "POST",
		body,
		headers: { origin: url, accept: "application/json", "cf-connecting-ip": address },
	});
	const answer = await response.json();
	const [shape, ...values] = JSON.parse(answer.data ?? "[{}]");
	const data = Object.fromEntries(Object.entries(shape).map(([key, at]) => [key, values[at - 1]]));
	return { ...answer, data };
}
const points = [
	[41, 2, 100, 0],
	[41.01, 2, 120, 900],
];
const hike = (photos = []) =>
	JSON.stringify({
		title: "A <script> on a hill",
		startedAt: 1.79e12,
		simulated: false,
		meters: 1100,
		ascent: 20,
		points,
		photos: photos.map((name) => ({ name, caption: "", latitude: 41, longitude: 2 })),
	});

test("somebody new sees what it is, simulates a hike and keeps it", async () => {
	const open = () => launchPersistent(profile);
	let context = await open();
	let page = await context.newPage();
	let wrong = watch(page);
	await page.goto(url, { waitUntil: "networkidle" });
	await page.getByRole("heading", { name: "A journal of your hikes" }).waitFor();
	await button(page, "Simulate a hike").click();
	await page.waitForURL(`${url}/record`);
	await button(page, "Simulated, 60 times as fast").waitFor();
	// So far that there is something to keep.
	await page.waitForTimeout(4000);
	await button(page, "Pause").click();
	await button(page, "Finish").click();
	await page.waitForURL(/\/hikes\/[\w-]{30,}$/);
	await button(page, "Simulated. Nobody walked this one.").waitFor();
	const address = page.url();
	assert.deepEqual(wrong, []);
	await context.close();

	// Another day: the hike is in the journal, and nobody has to be welcomed.
	context = await open();
	page = await context.newPage();
	wrong = watch(page);
	await page.goto(url, { waitUntil: "networkidle" });
	await page.getByText("6 hikes").waitFor();
	assert.equal(await page.getByText("A journal of your hikes").count(), 0);
	await page.goto(address);
	await button(page, "Simulated. Nobody walked this one.").waitFor();
	assert.deepEqual(wrong, []);
	await context.close();
});

test("a browser that keeps no files still has a journal, and says so", async () => {
	const page = await (await browser.newContext()).newPage();
	// What a private window of Firefox does, for the page and for SQLite's worker.
	const refuse = `StorageManager.prototype.getDirectory = () =>
		Promise.reject(new DOMException("Security error when calling GetDirectory", "SecurityError"));\n`;
	await page.addInitScript(refuse);
	await page.route("**/immutable/workers/*.js", async (route) => {
		const response = await route.fetch();
		await route.fulfill({ response, body: refuse + (await response.text()) });
	});
	await page.goto(url, { waitUntil: "networkidle" });
	await page.getByText("your journal is gone when you close the tab").waitFor();
	await page.getByText("5 hikes").waitFor();
	await page.context().close();
});

test("publishes a hike, shows it to others, and takes it down", async () => {
	const context = await browser.newContext();
	const page = await context.newPage();
	const wrong = watch(page);
	await comesFrom(context, network(9));
	await page.goto(`${url}/hikes/ratera/share`, { waitUntil: "networkidle" });
	await page.getByText(/for 30 days\. Anyone with the link/).waitFor();
	await send(page, "Publish");
	await page.getByText("Anyone with the link can see this hike").waitFor();
	await page.getByText(/^The page goes away on /).waitFor();
	const address = await page.getByText(/^http.*\/h\//).innerText();

	const others = await browser.newContext();
	await comesFrom(others, network(8));
	const other = await others.newPage();
	const wrongThere = watch(other);
	const response = await other.goto(address, { waitUntil: "networkidle" });
	assert.equal(response.headers()["x-robots-tag"], "noindex, noimageindex");
	assert.match(response.headers()["content-security-policy"], /frame-ancestors 'none'/);
	await other.getByRole("heading", { name: "Sant Maurici and Ratera" }).waitFor();
	await other.getByText(/This page goes away on /).waitFor();
	await other.getByText("Report this page").click();
	await send(other, "Send the report");
	await other.getByText("Thank you").waitFor();
	assert.deepEqual(wrongThere, []);

	await send(page, "Take it down");
	await page.getByRole("heading", { name: "Publish this hike" }).waitFor();
	assert.equal((await fetch(address)).status, 404);
	assert.deepEqual(wrong, []);
	await context.close();
	await others.close();
});

test("the server takes hikes with photos, without the place in them, and nothing else", async () => {
	const photo = await fs.openAsBlob(path.join(example, "src/lib/server/fixtures/with-place.jpg"));
	const name = "photo-1.jpg";
	const { data } = await post("/h?/publish", { hike: hike([name]), [name]: photo }, network(10));
	const bytes = Buffer.from(await (await fetch(`${url}/h/${data.id}/${name}`)).arrayBuffer());
	assert.ok(bytes.length > 1000 && !bytes.includes("GPS") && !bytes.includes("Example"));
	const html = await (await fetch(`${url}/h/${data.id}`)).text();
	assert.ok(html.includes("A &lt;script> on a hill") && !html.includes("A <script>"));
	for (const file of ["hike.json", "photo-2.jpg"]) {
		assert.equal((await fetch(`${url}/h/${data.id}/${file}`)).status, 404);
	}

	for (const [fields, status] of [
		[{ hike: "{}" }, 400],
		[{ hike: hike([name]) }, 400],
		[{ hike: hike([name]), [name]: new Blob(["<script>"]) }, 400],
		[{ hike: hike(), id: data.id, key: "wrong" }, 403],
	]) {
		const answer = await post("/h?/publish", fields, network(11));
		assert.equal(answer.status, status);
	}
	// The server refuses this from its size alone, while it is still being sent. That can break the
	// connection off before the answer is read, so a broken connection is tried again.
	const tooLarge = { hike: hike([name]), [name]: new Blob([photo, new Uint8Array(17e6)]) };
	let refused;
	for (let time = 0; time < 5 && !refused; time++) {
		refused = await post("/h?/publish", tooLarge, network(20 + time)).catch((error) => {
			if (!["EPIPE", "ECONNRESET", "UND_ERR_SOCKET"].includes(error.cause?.code)) throw error;
		});
	}
	assert.equal(refused?.status, 413);
	const { id, key } = data;
	assert.equal((await post("/h?/remove", { id, key: "wrong" }, network(12))).status, 403);
	assert.equal((await post("/h?/remove", { id, key }, network(12))).status, 200);
	assert.equal((await fetch(`${url}/h/${id}/${name}`)).status, 404);
});

test("one visitor cannot send form after form", async () => {
	const answers = [];
	for (let time = 0; time < 9; time++) {
		answers.push((await post("/h?/publish", { hike: "{}" }, network(13))).status);
	}
	assert.equal(answers[0], 400);
	assert.equal(answers.at(-1), 429);
	assert.equal((await post("/h?/publish", { hike: "{}" }, network(14))).status, 400);
});
