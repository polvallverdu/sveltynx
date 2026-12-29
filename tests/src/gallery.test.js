// The gallery with its real server: as a website, and through what the phone's router asks for.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { loadServerData, runAction } from "@sveltynx/kit/native/server-data";
import { launch } from "./browser.js";

const PORT = 5197;
const url = `http://localhost:${PORT}`;
const build = fileURLToPath(new URL("../../examples/gallery/build", import.meta.url));
let server;
let browser;

before(async () => {
	server = spawn(process.execPath, [build], {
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

test("the website checks a form, saves it, opens the menu and shows the long list", async () => {
	const page = await browser.newPage({ viewport: { width: 390, height: 700 } });
	const errors = [];
	page.on("pageerror", (error) => errors.push(error.message));
	await page.goto(url, { waitUntil: "networkidle" });
	assert.equal(page.url(), `${url}/components`);

	await page.getByRole("link", { name: "Form" }).last().click();
	await page.waitForURL(`${url}/form`);
	await page.getByText("Save", { exact: true }).click();
	await page.getByText("Write your name").waitFor();
	await page.fill("input[name=name]", "Ada");
	await page.fill("textarea[name=about]", "I like long walks");
	await page.getByRole("switch").click();
	assert.equal(await page.getByRole("switch").getAttribute("aria-checked"), "true");

	await page.getByText("Clear", { exact: true }).click();
	await page.getByRole("dialog").waitFor();
	await page.keyboard.press("Escape");
	assert.equal(await page.getByRole("dialog").count(), 0);
	assert.equal(await page.inputValue("input[name=name]"), "Ada");
	await page.getByText("Clear", { exact: true }).click();
	await page.getByRole("dialog").getByText("Clear it", { exact: true }).click();
	assert.equal(await page.inputValue("input[name=name]"), "");
	assert.equal(await page.getByRole("switch").getAttribute("aria-checked"), "false");

	await page.fill("input[name=name]", "Ada");
	await page.fill("textarea[name=about]", "I like long walks");
	await page.keyboard.press("Tab");
	await page.getByText("Save", { exact: true }).click();
	await page.waitForURL(`${url}/settings`);
	await page.getByText("The form saved Ada").waitFor();
	await page.getByText("Forget it", { exact: true }).click();
	await page.getByText("The form saved Ada").waitFor({ state: "detached" });

	await page.goto(`${url}/list`);
	await page.getByRole("link", { name: /^Beech 2\b/ }).click();
	await page.waitForURL(`${url}/list/2`);

	// The menu: the button opens it, the page behind is out of reach, and it closes in three ways.
	await page.goto(`${url}/settings`, { waitUntil: "networkidle" });
	const menu = page.locator(".sveltynx-drawer-panel");
	const isOpen = async () => !(await menu.evaluate((element) => element.inert));
	assert.equal(await isOpen(), false);
	for (const close of [
		() => page.keyboard.press("Escape"),
		() => page.mouse.click(380, 300),
		() => menu.getByRole("link", { name: "Settings" }).click(),
	]) {
		await page.click("[aria-label=Menu]");
		await page.waitForTimeout(400);
		assert.equal(await isOpen(), true);
		assert.equal(await page.locator(".sveltynx-drawer-page").evaluate((it) => it.inert), true);
		await close();
		await page.waitForTimeout(400);
		assert.equal(await isOpen(), false);
	}
	await page.waitForURL(`${url}/settings`);
	assert.deepEqual(errors, []);
	await page.close();
});

test("the arrow of a header goes back within the site, and never to the one before it", async () => {
	const page = await browser.newPage();
	// Another site, whose link opens a page of this one in the same tab.
	await page.route("http://elsewhere.test/", (route) =>
		route.fulfill({ contentType: "text/html", body: `<a href="${url}/list/2">Look</a>` }),
	);
	const arrow = page.getByRole("link", { name: "Back" });
	await page.goto("http://elsewhere.test/");
	await page.getByText("Look").click();
	await page.waitForURL(`${url}/list/2`, { waitUntil: "networkidle" });
	await arrow.click();
	await page.waitForURL(`${url}/list`);

	// From a page of this site it does go back, to what was there.
	await page.getByRole("link", { name: /^Beech 2\b/ }).click();
	await page.waitForURL(`${url}/list/2`);
	const before = await page.evaluate(() => navigation.currentEntry.index);
	await arrow.click();
	await page.waitForURL(`${url}/list`);
	assert.equal(await page.evaluate(() => navigation.currentEntry.index), before - 1);

	// So it does in a browser that has only the length of its history.
	await page.addInitScript(() => Object.defineProperty(window, "navigation", { value: undefined }));
	await page.goto(`${url}/list`, { waitUntil: "networkidle" });
	await page.getByRole("link", { name: /^Beech 2\b/ }).click();
	await page.waitForURL(`${url}/list/2`);
	const length = await page.evaluate(() => history.length);
	await arrow.click();
	await page.waitForURL(`${url}/list`);
	assert.equal(await page.evaluate(() => history.length), length);
	await page.close();
});

test("the phone's router understands SvelteKit's server", async () => {
	// The phone keeps cookies itself. Node does not.
	const { fetch } = globalThis;
	let cookie = "";
	globalThis.fetch = async (address, init) => {
		const response = await fetch(address, { ...init, headers: { ...init?.headers, cookie } });
		for (const set of response.headers.getSetCookie()) cookie = set.split(";")[0];
		return response;
	};
	const at = (pathname) => new URL(pathname, url);
	const act = (pathname, fields) =>
		runAction(at(pathname), new URLSearchParams(fields), new AbortController().signal, {});
	try {
		assert.deepEqual(await loadServerData(at("/"), [true, true], {}), {
			type: "redirect",
			status: 303,
			location: "/components",
			offline: false,
		});
		const refused = await act("/form?/save", { name: "", about: "short" });
		assert.equal(refused.type, "failure");
		assert.equal(refused.status, 400);
		assert.equal(refused.data.errors.name, "Write your name");
		const saved = await act("/form?/save", { name: "bob", about: "a long story" });
		assert.deepEqual([saved.type, saved.location], ["redirect", "/settings"]);

		const list = await loadServerData(at("/list"), [true, true], {});
		assert.deepEqual(list.nodes[0].data, { name: "bob" });
		assert.equal(list.nodes[1].data.rows.length, 1000);
		assert.ok(list.nodes[1].data.rows[0].changed instanceof Date);
		const forgotten = await act("/form?/forget", {});
		assert.deepEqual([forgotten.type, forgotten.data], ["success", { forgotten: true }]);

		const { id } = list.nodes[1].data.rows[0];
		const row = await loadServerData(at(`/list/${id}`), [false, true], {});
		assert.equal(row.nodes[0]?.type ?? "skip", "skip");
		assert.deepEqual([...row.nodes[1].uses.params], ["id"]);
		const missing = await loadServerData(at("/list/none"), [false, true], {});
		assert.equal(missing.nodes[1].type, "error");
		assert.equal(missing.nodes[1].error.message, "There is no such row");
	} finally {
		globalThis.fetch = fetch;
	}
});

test("the website shows a picture and a film to look around in, and gives them back", async () => {
	const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
	const errors = [];
	page.on("pageerror", (error) => errors.push(error.message));
	await page.goto(`${url}/xr`, { waitUntil: "networkidle" });
	await page.getByText("Nothing shown").waitFor();

	// A picture of 360°: dragging turns the view, and the button closes it.
	await page.getByText("Show around me", { exact: true }).click();
	const view = page.getByRole("dialog", { name: "Immersive view" });
	await view.waitFor();
	await page.getByText("Showing now").waitFor();
	const canvas = view.locator("canvas");
	await page.waitForTimeout(500);
	const ahead = await canvas.screenshot();
	await page.mouse.move(400, 300);
	await page.mouse.down();
	await page.mouse.move(700, 300, { steps: 5 });
	await page.mouse.up();
	const turned = await canvas.screenshot();
	assert.notDeepEqual(turned, ahead);
	await view.getByRole("button", { name: "Close" }).click();
	await view.waitFor({ state: "detached" });
	await page.getByText("Nothing shown").waitFor();

	// The film plays on in the same element: its time goes on, and Escape closes the view.
	await page.getByText("Play around me", { exact: true }).click();
	await view.waitFor();
	const time = () => page.evaluate(() => document.querySelector("video")?.currentTime ?? 0);
	const before = await time();
	await page.waitForTimeout(1500);
	assert.ok((await time()) > before, "the film plays while it is shown around");
	await page.keyboard.press("Escape");
	await view.waitFor({ state: "detached" });
	assert.equal(await page.evaluate(() => document.querySelector("video")?.paused), false);

	// A browser has no panels in space: the panel's children stay on the page and work there.
	await page.getByText("Tap", { exact: true }).click();
	await page.getByText("Tapped 1 times").waitFor();
	assert.deepEqual(errors, []);
	await page.close();
});
