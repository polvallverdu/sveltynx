// The notes app with its real server: as a website, and through what the phone's router asks for.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { loadServerData, runAction } from "@sveltynx/kit/native/server-data";
import { launch } from "./browser.js";

const PORT = 5197;
const url = `http://localhost:${PORT}`;
const build = fileURLToPath(new URL("../../examples/notes/build", import.meta.url));
// The server keeps its notes in the folder it starts in.
const folder = fs.mkdtempSync(path.join(os.tmpdir(), "sveltynx-notes-"));
let server;
let browser;

before(async () => {
	server = spawn(process.execPath, [build], {
		cwd: folder,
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
	fs.rmSync(folder, { recursive: true, force: true });
});

test("the website signs in, checks a form, saves, finds and deletes", async () => {
	const page = await browser.newPage({ viewport: { width: 390, height: 700 } });
	const errors = [];
	page.on("pageerror", (error) => errors.push(error.message));
	await page.goto(url, { waitUntil: "networkidle" });
	assert.equal(page.url(), `${url}/login`);
	await page.fill("input[name=name]", "ada");
	await page.fill("input[name=password]", "a long password");
	await page.keyboard.press("Enter");
	await page.waitForURL(`${url}/`);

	await page.click("[aria-label='New note']");
	await page.waitForURL(`${url}/notes/new`);
	await page.getByText("Save", { exact: true }).click();
	await page.getByText("Give the note a title").waitFor();
	await page.fill("input[name=title]", "Milk");
	await page.getByRole("switch").click();
	await page.getByText("Save", { exact: true }).click();
	await page.waitForURL(`${url}/`);

	await page.getByRole("link", { name: "Search" }).click();
	await page.fill("input", "mil");
	await page.getByRole("link", { name: "Milk" }).click();
	await page.waitForURL(/\/notes\/\w+$/);
	assert.equal(await page.getByRole("switch").getAttribute("aria-checked"), "true");

	await page.click("[aria-label=Delete]");
	await page.getByRole("dialog").waitFor();
	await page.keyboard.press("Escape");
	assert.equal(await page.getByRole("dialog").count(), 0);
	await page.click("[aria-label=Delete]");
	await page.getByRole("dialog").getByText("Delete", { exact: true }).click();
	await page.waitForURL(`${url}/`);
	await page.getByText("You have no notes yet").waitFor();

	// The menu: the button opens it, the page behind is out of reach, and it closes in three ways.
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
			location: "/login",
			offline: false,
		});
		const refused = await act("/login", { name: "", password: "short" });
		assert.equal(refused.type, "failure");
		assert.equal(refused.status, 400);
		assert.equal(refused.data.errors.name, "Write your name");
		const signedIn = await act("/login", { name: "bob", password: "a long password" });
		assert.deepEqual([signedIn.type, signedIn.location], ["redirect", "/"]);
		const added = await act("/settings?/samples", {});
		assert.deepEqual([added.type, added.data], ["success", { added: 1000 }]);

		const home = await loadServerData(at("/"), [true, true], {});
		assert.deepEqual(home.nodes[0].data, { user: { name: "bob" } });
		assert.equal(home.nodes[1].data.total, 1000);
		assert.ok(home.nodes[1].data.notes[0].changed instanceof Date);

		const { id } = home.nodes[1].data.notes[0];
		const note = await loadServerData(at(`/notes/${id}`), [false, true], {});
		assert.equal(note.nodes[0]?.type ?? "skip", "skip");
		assert.deepEqual([...note.nodes[1].uses.params], ["id"]);
		const missing = await loadServerData(at("/notes/none"), [false, true], {});
		assert.equal(missing.nodes[1].type, "error");
		assert.equal(missing.nodes[1].error.message, "There is no such note");
	} finally {
		globalThis.fetch = fetch;
	}
});
