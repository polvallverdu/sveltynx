// A new app with every piece, as a website: the pages that the pieces bring, and the website as an app
// that installs, opens without a connection and takes a new version.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { launch } from "./browser.js";
import { packed, run } from "./packed.js";

const PORT = 5196;
const url = `http://localhost:${PORT}`;
const folder = fs.mkdtempSync(path.join(os.tmpdir(), "sveltynx-pieces-"));
let app;
let server;
let browser;

const inApp = (...file) => path.join(app, ...file);
function edit(file, from, to) {
	const text = fs.readFileSync(inApp(file), "utf8");
	assert.ok(text.includes(from), `${file} has no ${from}`);
	fs.writeFileSync(
		inApp(file),
		text.replace(from, () => to),
	);
}

/** Starts the website that `folder` has. */
async function start(build) {
	server = spawn(process.execPath, [inApp(build)], {
		cwd: folder,
		env: { ...process.env, PORT, ORIGIN: url },
		stdio: ["ignore", "pipe", "inherit"],
	});
	await new Promise((resolve, reject) => {
		server.stdout.once("data", resolve);
		server.once("exit", () => reject(new Error("The server did not start")));
	});
}
/** What a page sees without a connection, and in the middle of a release. */
async function stop() {
	const gone = new Promise((resolve) => server.once("exit", resolve));
	server.kill("SIGKILL");
	await gone;
}

before(async () => {
	app = packed(folder)(
		"app",
		...["sign-in", "sqlite", "map", "notifications", "pwa", "github"].map((name) => `--${name}`),
	);
	// The website then also has the phone's bundle, which no browser should download.
	edit("sveltynx.config.js", "// updates: true", "updates: true");
	run(app, "bun", "run", "build");
	fs.renameSync(inApp("build"), inApp("build-1"));
	fs.copyFileSync(inApp(".sveltynx/bundle/main.lynx.bundle"), inApp("build-1/phone.bundle"));

	// The next version. Its service worker is one file, as SvelteKit also takes it.
	edit("src/routes/about/+page.svelte", "This is a native screen.", "This is version two.");
	fs.renameSync(inApp("src/service-worker/index.ts"), inApp("src/service-worker.ts"));
	fs.rmSync(inApp("src/service-worker"), { recursive: true });
	run(app, "bun", "run", "build");
	browser = await launch();
	await start("build-1");
});
after(async () => {
	await browser?.close();
	server?.kill();
	fs.rmSync(folder, { recursive: true, force: true });
});

async function open() {
	const context = await browser.newContext({ viewport: { width: 390, height: 700 } });
	const page = await context.newPage();
	const errors = [];
	page.on("pageerror", (error) => errors.push(error.message));
	return { context, page, errors };
}

/** What the service worker keeps, by the name of the version. */
const kept = (page) =>
	page.evaluate(async () => {
		const all = {};
		for (const name of await caches.keys()) {
			const requests = await (await caches.open(name)).keys();
			all[name] = requests.map(({ url }) => new URL(url).pathname);
		}
		return all;
	});

test("signs up, signs out and signs in", async () => {
	const { context, page, errors } = await open();
	await page.goto(`${url}/account`, { waitUntil: "networkidle" });
	assert.equal(page.url(), `${url}/login`);
	const submit = () => page.locator("button[type=submit]").click();

	await page.fill("input[name=name]", "ada");
	await page.fill("input[name=password]", "a long password");
	await submit();
	await page.getByText("The name or the password is wrong").waitFor();
	await page.getByText("Create an account", { exact: true }).click();
	await submit();
	await page.waitForURL(`${url}/account`);
	await page.getByText("You are signed in as ada.").waitFor();
	const [cookie] = await context.cookies();
	assert.equal(cookie.httpOnly, true);
	const file = fs.readFileSync(path.join(folder, ".data/accounts.json"), "utf8");
	assert.ok(!file.includes(cookie.value) && !file.includes("a long password"));

	await submit();
	await page.waitForURL(`${url}/login`);
	// The old cookie is worth nothing now.
	await context.addCookies([cookie]);
	await page.goto(`${url}/account`, { waitUntil: "networkidle" });
	assert.equal(page.url(), `${url}/login`);

	await page.getByText("Create an account", { exact: true }).click();
	await page.fill("input[name=name]", "Ada");
	await page.fill("input[name=password]", "another password");
	await submit();
	await page.getByText("Somebody has this name already").waitFor();
	await page.getByText("I have an account", { exact: true }).click();
	await page.fill("input[name=password]", "a long password");
	await submit();
	await page.getByText("You are signed in as ada.").waitFor();
	assert.deepEqual(errors, []);
	await context.close();
});

test("the home page opens the page of each piece", async () => {
	const { context, page, errors } = await open();
	for (const [link, title] of [
		["Notes on this phone", "Notes"],
		["Map", "Map"],
		["Reminder", "Reminder"],
		["Account", "Sign in"],
	]) {
		await page.goto(url, { waitUntil: "networkidle" });
		await page.getByText(link, { exact: true }).click();
		await page.getByRole("heading", { name: title }).waitFor();
	}
	await page.goto(`${url}/notes`, { waitUntil: "networkidle" });
	await page.fill("input", "Milk");
	await page.getByText("Add", { exact: true }).click();
	await page.getByText("Milk").waitFor();
	await page.reload();
	await page.getByText("Milk").waitFor();
	await page.getByText("Delete", { exact: true }).click();
	await page.getByText("Notes stay on this phone").waitFor();
	assert.deepEqual(errors, []);
	await context.close();
});

test("the phone's bundle has nothing of the service worker", () => {
	const bundle = fs.readFileSync(inApp("build-1/phone.bundle"));
	assert.ok(bundle.includes("Tapped"), "the texts of a bundle can be found in it");
	assert.ok(!bundle.includes("offline.html"));
});

test("installs, opens offline after one visit, and takes a new version", async () => {
	const { context, page, errors } = await open();
	assert.ok(fs.existsSync(inApp("build-1/client/_app/sveltynx")), "it has the phone's bundle");
	await page.goto(url, { waitUntil: "networkidle" });
	const chrome = await context.newCDPSession(page);
	const { errors: wrong } = await chrome.send("Page.getAppManifest");
	assert.deepEqual(wrong, []);
	const { installabilityErrors } = await chrome.send("Page.getInstallabilityErrors");
	// A window without a profile cannot install anything.
	assert.deepEqual(
		installabilityErrors.filter(({ errorId }) => errorId !== "in-incognito"),
		[],
	);
	await page.evaluate(async () => void (await navigator.serviceWorker.ready));

	// Somebody signs in, and looks around.
	await page.goto(`${url}/login`, { waitUntil: "networkidle" });
	await page.getByText("Create an account", { exact: true }).click();
	await page.fill("input[name=name]", "grace");
	await page.fill("input[name=password]", "a long password");
	await page.locator("button[type=submit]").click();
	await page.getByText("You are signed in as grace.").waitFor();
	await page.reload({ waitUntil: "networkidle" });

	const [[first, files], ...more] = Object.entries(await kept(page));
	assert.deepEqual(more, []);
	const pages = files.filter((file) => !file.startsWith("/_app/immutable/")).sort();
	assert.deepEqual(pages, [
		"/about",
		"/favicon.png",
		"/notes",
		"/offline.html",
		"/reminder",
		"/settings",
	]);

	await stop();
	await page.goto(`${url}/about`);
	await page.getByText("This is a native screen.").waitFor();
	// It is the app and not a picture of it: its links work.
	await page.getByText("Settings", { exact: true }).click();
	await page.getByText("Appearance").waitFor();
	await page.goto(`${url}/notes`);
	await page.fill("input", "Without a connection");
	await page.getByText("Add", { exact: true }).click();
	await page.getByText("Without a connection").waitFor();
	for (const personal of ["/", "/account"]) {
		await page.goto(url + personal);
		await page.getByRole("heading", { name: "No connection" }).waitFor();
	}
	// An installed app opens at the home page, so what works has to be reachable from here.
	const links = await page.locator("nav a").evaluateAll((all) => all.map((a) => a.pathname));
	assert.deepEqual(links.sort(), ["/about", "/notes", "/reminder", "/settings"]);
	await page.getByRole("link", { name: "Notes" }).click();
	await page.getByText("Without a connection").waitFor();

	// The connection is back, and the server has another version. The page of the first one is open.
	await start("build-1");
	await page.goto(`${url}/settings`, { waitUntil: "networkidle" });
	await page.evaluate(() => {
		globalThis.isOld = true;
	});
	await stop();
	await start("build");
	// SvelteKit asks when the window comes to the front, and each hour.
	const asked = page.waitForResponse(/version\.json/);
	await page.evaluate(() => dispatchEvent(new Event("focus")));
	await asked;
	await page.getByText("Home", { exact: true }).click();
	await page.waitForURL(`${url}/`);
	await page.waitForFunction(() => !globalThis.isOld);
	await page.goto(`${url}/about`, { waitUntil: "networkidle" });
	await page.getByText("This is version two.").waitFor();
	assert.deepEqual(errors, []);

	// With the last window of the old version its files go too.
	await page.evaluate(async () => {
		const registration = await navigator.serviceWorker.ready;
		await registration.update();
		while (!registration.waiting) await new Promise((resolve) => setTimeout(resolve, 50));
	});
	await page.close();
	const next = await context.newPage();
	await next.goto(`${url}/about`, { waitUntil: "networkidle" });
	await next.waitForFunction(async (old) => !(await caches.keys()).includes(old), first);
	assert.equal(Object.keys(await kept(next)).length, 1);
	await stop();
	await next.reload();
	await next.getByText("This is version two.").waitFor();
	await context.close();
});
