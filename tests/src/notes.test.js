// The notes app as Cloudflare runs it: the built Worker in workerd, with a local D1, R2 and Images.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import path from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { launch } from "./browser.js";

const PORT = 5186;
const url = `http://localhost:${PORT}`;
const example = fileURLToPath(new URL("../../examples/notes", import.meta.url));
const photo = fileURLToPath(
	new URL("../../examples/trails/src/lib/samples/photos/coast-tamariu.webp", import.meta.url),
);
// Nothing here may reach a real account.
const env = { ...process.env, CLOUDFLARE_API_TOKEN: "none" };
let server;
let browser;

before(async () => {
	const { status, stderr } = spawnSync("bun", ["scripts/migrate.ts"], {
		cwd: example,
		env,
		encoding: "utf8",
	});
	assert.equal(status, 0, stderr);
	const vite = path.join(example, "node_modules/vite/bin/vite.js");
	server = spawn(process.execPath, [vite, "preview", "--port", PORT, "--strictPort"], {
		cwd: example,
		env,
		stdio: ["ignore", "ignore", "inherit"],
	});
	let isOver = false;
	server.once("exit", () => {
		isOver = true;
	});
	const end = Date.now() + 30_000;
	while (!(await fetch(`${url}/welcome`).catch(() => undefined))?.ok) {
		if (isOver || Date.now() > end) throw new Error("The server did not start");
		await new Promise((resolve) => setTimeout(resolve, 200));
	}
	browser = await launch();
});
after(async () => {
	await browser?.close();
	server?.kill();
});

let visitors = 0;
/** A browser of its own, at an address of its own, as the limits count by address. */
async function visit(options = {}) {
	const ip = `10.${process.pid % 250}.${Math.floor(Date.now() / 1000) % 250}.${++visitors}`;
	const context = await browser.newContext({
		viewport: { width: 390, height: 780 },
		extraHTTPHeaders: { "cf-connecting-ip": ip },
		...options,
	});
	const page = await context.newPage();
	const errors = [];
	page.on("pageerror", (error) => errors.push(error.message));
	return { context, page, errors };
}

const PASSWORD = "a long password";
const newEmail = () => `t${Date.now()}-${++visitors}@example.com`;

async function fill(page, email, password, name) {
	if (name) await page.fill("input[name^=name]", name);
	await page.fill("input[name^=email]", email);
	await page.fill("input[type=password]", password);
	await page.locator("form button[type=submit]").click();
}
async function signUp(page, email = newEmail()) {
	await page.goto(`${url}/sign-up`, { waitUntil: "networkidle" });
	await fill(page, email, PASSWORD, "Ana");
	await page.waitForURL(`${url}/`);
	return email;
}
async function signIn(page, email) {
	await page.goto(`${url}/sign-in`, { waitUntil: "networkidle" });
	await fill(page, email, PASSWORD);
	await page.waitForURL(`${url}/`);
}
async function tryIt(page) {
	await page.goto(url, { waitUntil: "networkidle" });
	assert.equal(page.url(), `${url}/welcome`);
	await page.getByText("Try it without an account").click();
	await page.waitForURL(`${url}/`);
	await page.getByText("A good place to start").waitFor();
}
const said = (page, words) => page.getByRole("status").filter({ hasText: words }).waitFor();
const title = (page) => page.getByRole("textbox", { name: "Title", exact: true });
const text = (page) => page.getByRole("textbox", { name: "Text", exact: true });

/** Starts a note and gives its address. */
async function write(page, heading, body) {
	if (page.url() !== `${url}/`) await page.goto(url, { waitUntil: "networkidle" });
	await page.getByRole("link", { name: "New note" }).click();
	await title(page).fill(heading);
	await text(page).last().fill(body);
	await said(page, "Saved");
	return page.url().replace("?new", "");
}

test("a guest writes, ticks, labels, searches, deletes and takes it back", async () => {
	const { context, page, errors } = await visit();
	await tryIt(page);
	await page.getByRole("link", { name: "New note" }).click();
	await page.waitForURL(/\/notes\/[0-9a-f-]{36}\?new$/);
	// The cursor is in the title already.
	await title(page).and(page.locator(":focus")).waitFor();
	await page.keyboard.type("Moving house");
	await page.getByText("To do", { exact: true }).click();
	await page.keyboard.type("Boxes");
	await page.keyboard.press("Enter");
	await page.keyboard.type("Call the plumber");
	await page.keyboard.press("Enter");
	await page.keyboard.press("Backspace");
	await page.getByRole("checkbox").first().click();
	await said(page, "Saved");

	const address = page.url().replace("?new", "");
	const labels = page.getByRole("button", { name: "Labels", exact: true });
	await labels.click();
	await page.getByText("Change labels…").click();
	await page.waitForURL(`${url}/labels`);
	await page.getByRole("textbox", { name: "A new label" }).fill("Urgent");
	// It is in the list at once, so wait for the server before leaving the page.
	const added = page.waitForResponse(/addLabel/);
	await page.getByRole("button", { name: "Add", exact: true }).click();
	await added;
	await page.getByRole("button", { name: "Change Urgent" }).waitFor();
	await page.goto(address, { waitUntil: "networkidle" });
	await labels.click();
	await page.getByRole("menuitemcheckbox", { name: "Urgent" }).click();
	await page.getByRole("menu").waitFor({ state: "detached" });
	await page.getByText("Urgent", { exact: true }).filter({ visible: true }).first().waitFor();
	await said(page, "Saved");

	await page.reload({ waitUntil: "networkidle" });
	assert.equal(await title(page).inputValue(), "Moving house");
	const boxes = page.getByRole("checkbox");
	assert.equal(await boxes.count(), 2);
	assert.equal(await boxes.first().getAttribute("aria-checked"), "true");
	await page.getByText("Urgent", { exact: true }).filter({ visible: true }).first().waitFor();

	await page.goto(url, { waitUntil: "networkidle" });
	const row = page.getByRole("link", { name: /Moving house/ });
	await row.getByText("1/2").waitFor();
	await page.getByRole("link", { name: "Urgent", exact: true }).click();
	await page.getByText("Saturday market").waitFor({ state: "detached" });
	await page.getByRole("link", { name: "All", exact: true }).click();
	await page.getByRole("textbox", { name: "Search everything" }).fill("plumb");
	await page.getByText("Saturday market").waitFor({ state: "detached" });
	await row.click();
	await page.waitForURL(address);
	await title(page).waitFor();
	await page.getByRole("button", { name: "More" }).filter({ visible: true }).click();
	await page.getByText("Delete", { exact: true }).click();
	await page.getByText("It is in the bin").waitFor();
	await page.getByText("Undo", { exact: true }).click();
	await page.getByRole("textbox", { name: "Search everything" }).fill("");
	await row.waitFor();

	// Nobody could come back to the notes of a guest, so signing out asks first.
	await page.getByRole("link", { name: "Settings" }).filter({ visible: true }).click();
	await page.getByRole("button", { name: "Sign out", exact: true }).click();
	await page.getByRole("alertdialog").getByText("Delete them", { exact: true }).click();
	await page.waitForURL(`${url}/welcome`);
	assert.deepEqual(errors, []);
	await context.close();
});

test("an account gets the guest's notes, says what is wrong, and signs out other devices", async () => {
	const { context, page, errors } = await visit();
	await tryIt(page);
	await write(page, "From before", "as a guest");
	const email = await signUp(page);
	await page.getByRole("link", { name: /From before/ }).waitFor();

	const other = await visit();
	await other.page.goto(`${url}/sign-in`, { waitUntil: "networkidle" });
	await fill(other.page, email, "not the password");
	await other.page.getByRole("alert").filter({ hasText: "Invalid email or password" }).waitFor();
	await signIn(other.page, email);
	await other.page.getByRole("link", { name: /From before/ }).waitFor();

	await page.goto(`${url}/settings`, { waitUntil: "networkidle" });
	// It goes from the list at once, so wait for the server.
	const answered = page.waitForResponse(/signOutDevice/);
	await page.getByRole("button", { name: /^Sign out Chrome/ }).click();
	await answered;
	await page.getByRole("button", { name: /^Sign out Chrome/ }).waitFor({ state: "detached" });
	await other.page.reload();
	await other.page.waitForURL(`${url}/welcome`);

	await page.getByRole("button", { name: "Sign out", exact: true }).click();
	await page.waitForURL(`${url}/welcome`);
	await page.goto(url);
	assert.equal(page.url(), `${url}/welcome`);
	// Nothing of the notes stays in the browser.
	const kept = await page.evaluate(() => Object.keys(localStorage).join());
	assert.ok(!kept.includes("notes:"), kept);
	assert.deepEqual(errors, []);
	await context.close();
	await other.context.close();
});

test("nobody reaches the note or the picture of another, and deleting an account deletes both", async () => {
	const ana = await visit();
	await signUp(ana.page);
	const address = await write(ana.page, "Secret plan", "for Ana only");
	const choosing = ana.page.waitForEvent("filechooser");
	await ana.page.getByText("Photo", { exact: true }).click();
	await (await choosing).setFiles(photo);
	const image = ana.page.getByRole("img", { name: "A picture in this note" });
	await image.waitFor();
	const picture = `${url}${await image.getAttribute("src")}`;
	await said(ana.page, "Saved");
	const mine = await ana.context.request.get(picture);
	assert.deepEqual([mine.status(), mine.headers()["content-type"]], [200, "image/webp"]);
	const small = await ana.context.request.get(`${picture}?small`);
	assert.ok((await small.body()).length < (await mine.body()).length);

	const bob = await visit();
	await tryIt(bob.page);
	assert.equal((await bob.context.request.get(picture)).status(), 404);
	assert.equal((await fetch(picture)).status, 401);
	await bob.page.goto(address, { waitUntil: "networkidle" });
	await bob.page.getByText("There is no such note").waitFor();
	assert.ok(!(await bob.page.content()).includes("Secret plan"));
	await bob.page.goto(`${url}/?q=secret`, { waitUntil: "networkidle" });
	await bob.page.getByText("Nothing with these words").waitFor();
	// Bob's app writes a note with the id of Ana's.
	await bob.page.goto(`${address}?new`, { waitUntil: "networkidle" });
	await title(bob.page).fill("Mine now");
	await said(bob.page, "There is no such note");
	await ana.page.reload({ waitUntil: "networkidle" });
	assert.equal(await title(ana.page).inputValue(), "Secret plan");

	await ana.page.goto(`${url}/settings`, { waitUntil: "networkidle" });
	await ana.page.fill("input[type=password]", PASSWORD);
	await ana.page.getByText("Delete my account", { exact: true }).click();
	await ana.page.getByRole("alertdialog").getByText("Delete it", { exact: true }).click();
	await ana.page.waitForURL(`${url}/welcome`);
	assert.equal((await ana.context.request.get(picture)).status(), 401);
	await ana.context.close();
	await bob.context.close();
});

test("what is written without a connection goes out later, also after the browser crashed", async () => {
	const { context, page } = await visit();
	const email = await signUp(page);
	const address = await write(page, "On the plane", "before");
	await context.setOffline(true);
	await text(page).last().fill("before, and in the air");
	await said(page, "not sent yet");
	// Notes that were seen open, and new ones too.
	await page.getByRole("link", { name: "Back" }).click();
	await page.getByText("not sent", { exact: true }).waitFor();
	await page.getByRole("link", { name: "New note" }).click();
	await title(page).fill("A new one up here");
	await said(page, "not sent yet");
	// It ends in the middle. A page that closes in peace has its connection back for a moment.
	await page.goto("chrome://crash").catch(() => {});
	await page.close();

	const elsewhere = await visit();
	await signIn(elsewhere.page, email);
	await elsewhere.page.goto(address, { waitUntil: "networkidle" });
	assert.equal(await text(elsewhere.page).last().inputValue(), "before");

	await context.setOffline(false);
	const next = await context.newPage();
	await next.goto(address, { waitUntil: "networkidle" });
	assert.equal(await text(next).last().inputValue(), "before, and in the air");
	await said(next, "Saved");
	await elsewhere.page.goto(url, { waitUntil: "networkidle" });
	await elsewhere.page.getByRole("link", { name: /A new one up here/ }).waitFor();
	await elsewhere.page.goto(address, { waitUntil: "networkidle" });
	assert.equal(await text(elsewhere.page).last().inputValue(), "before, and in the air");
	await context.close();
	await elsewhere.context.close();
});

test("two devices that write in one note keep both texts", async () => {
	const phone = await visit();
	const email = await signUp(phone.page);
	const address = await write(phone.page, "Recipe", "flour");
	const tablet = await visit({ viewport: { width: 1200, height: 800 } });
	await signIn(tablet.page, email);
	await tablet.page.goto(address, { waitUntil: "networkidle" });
	// The server fails for a while, which is no other than having no connection.
	await tablet.page.route("**/saveNote*", (route) => route.fulfill({ status: 500, body: "" }));
	await text(tablet.page).last().fill("flour, two eggs");
	await said(tablet.page, "not sent yet");
	await text(phone.page).last().fill("flour and milk");
	await said(phone.page, "Saved");
	await tablet.page.unroute("**/saveNote*");
	await tablet.page.getByText("written on two devices").waitFor({ timeout: 20_000 });
	assert.equal(await text(tablet.page).last().inputValue(), "flour, two eggs");
	await tablet.page.getByText("Open the other one").click();
	await tablet.page.waitForURL(address);
	await tablet.page.waitForFunction(() =>
		[...document.querySelectorAll("textarea")].some((field) => field.value === "flour and milk"),
	);
	// On a wide window the list is next to the note.
	assert.equal(await tablet.page.getByRole("link", { name: /Recipe/ }).count(), 2);
	await phone.context.close();
	await tablet.context.close();
});

test("the website works without JavaScript", async () => {
	const { context, page } = await visit({ javaScriptEnabled: false });
	await page.goto(url);
	await page.getByText("Try it without an account").click();
	await page.waitForURL(`${url}/`);
	await page.getByRole("link", { name: /Saturday market/ }).click();
	const body = page.locator("textarea[rows='14']");
	assert.match(await body.inputValue(), /^- \[ \] Tomatoes/);
	await page.getByRole("button", { name: "Tick" }).first().click();
	assert.match(await body.inputValue(), /^- \[x\] Tomatoes/);
	await page.goto(`${url}/notes/new`);
	await page.locator("input[aria-label=Title]").fill("Plain");
	await body.fill("paper\n- [ ] ink");
	await page.getByRole("button", { name: "Save" }).click();
	assert.equal(await body.inputValue(), "paper\n- [ ] ink");
	await page.goto(`${url}/?q=ink`);
	await page.getByRole("link", { name: /Plain/ }).waitFor();
	await context.close();
});

test("the server sends careful headers, refuses other websites, and slows down who tries passwords", async () => {
	const { headers } = await fetch(`${url}/welcome`);
	assert.match(
		headers.get("content-security-policy"),
		/default-src 'self'.*frame-ancestors 'none'/,
	);
	assert.equal(headers.get("x-content-type-options"), "nosniff");
	assert.equal(headers.get("cache-control"), "private, no-store");
	// Better Auth's own addresses are not open, but for the end of a login with GitHub.
	assert.equal((await fetch(`${url}/api/auth/get-session`)).status, 404);

	const { context, page } = await visit();
	await page.goto(`${url}/sign-in`, { waitUntil: "networkidle" });
	const action = `${url}/sign-in${await page.locator("form").getAttribute("action")}`;
	const name = async (field) => page.locator(`input[name^=${field}]`).getAttribute("name");
	const body = new URLSearchParams({
		[await name("email")]: newEmail(),
		[await name("_password")]: "some password",
	});
	const ip = `10.1.${process.pid % 250}.${visitors}`;
	const attempt = (origin) =>
		fetch(action, {
			method: "POST",
			headers: { accept: "text/html", origin, "cf-connecting-ip": ip },
			body,
		});
	assert.equal((await attempt("https://elsewhere.example")).status, 403);
	const answers = [];
	for (let index = 0; index < 12; index++) answers.push(await (await attempt(url)).text());
	assert.match(answers[0], /Invalid email or password/);
	assert.match(answers.at(-1), /Too many tries/);
	await context.close();
});

test("a menu of the bar and a choice close outside and with escape, and take the keyboard", async () => {
	const { context, page, errors } = await visit({ viewport: { width: 1280, height: 800 } });
	await tryIt(page);
	const more = page.getByRole("button", { name: "More", exact: true });
	const menu = page.getByRole("menu", { name: "More" });
	const isGone = () => menu.waitFor({ state: "detached" });
	const hasFocus = (locator) => locator.and(page.locator(":focus")).waitFor();

	await more.click();
	await menu.waitFor();
	await page.mouse.click(900, 500);
	await isGone();
	await hasFocus(more);

	await page.keyboard.press("Enter");
	await menu.waitFor();
	await page.keyboard.press("Escape");
	await isGone();

	await more.click();
	await menu.waitFor();
	await page.locator("[role=menu]:focus, [role=menu] :focus").waitFor();
	await page.keyboard.press("l");
	await hasFocus(page.getByRole("menuitem", { name: "Labels" }));
	await page.keyboard.press("Enter");
	await page.waitForURL(`${url}/labels`);
	await isGone();

	const color = page.getByRole("combobox", { name: "Highlighter" });
	const list = page.getByRole("listbox");
	await color.click();
	await list.waitFor();
	await page.mouse.click(900, 20);
	await list.waitFor({ state: "detached" });
	await color.click();
	await page.getByRole("option", { name: "Green" }).click();
	await list.waitFor({ state: "detached" });
	await color.filter({ hasText: "Green" }).waitFor();
	assert.deepEqual(errors, []);
	await context.close();
});

test("a row of the list grows into its note and back, and stays a list in a wide window", async () => {
	/** The notes whose row moved in the last transition. */
	const moved = async (page) => {
		const names = await (await page.waitForFunction(() => window.moved)).jsonValue();
		await page.evaluate(() => {
			window.moved = undefined;
		});
		return names;
	};
	for (const [width, isWide] of [
		[390, false],
		[1200, true],
	]) {
		const { context, page, errors } = await visit({ viewport: { width, height: 800 } });
		await page.addInitScript(() => {
			const start = document.startViewTransition.bind(document);
			document.startViewTransition = (change) => {
				window.moved = undefined;
				const transition = start(change);
				transition.ready.then(() =>
					setTimeout(() => {
						// Its corners move, and it fades over the note, which needs a look of it.
						const names = (part, isOwn) =>
							document
								.getAnimations()
								.filter((one) => one instanceof CSSAnimation !== isOwn)
								.map(({ effect }) => part.exec(effect?.pseudoElement)?.[1])
								.filter(Boolean);
						const faded = names(/(?:old|new)\((note-.+)\)/, false);
						window.moved = names(/group\((note-.+)\)/, true).filter((name) => faded.includes(name));
					}),
				);
				return transition;
			};
		});
		await tryIt(page);
		await moved(page);
		await page.waitForTimeout(600);
		await page.getByText("Saturday market").first().click();
		await title(page).waitFor();
		assert.equal((await moved(page)).length, isWide ? 0 : 1);
		await page.waitForTimeout(600);
		await page.goBack();
		// A list draws a row only when it knows that it is on the screen, and it was hidden until now.
		assert.equal((await moved(page)).length, isWide ? 0 : 1);
		assert.deepEqual(errors, []);
		await context.close();
	}
});
