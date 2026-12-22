// The docs' playground, on the built website: it runs code, says what is wrong with it, and keeps
// the code of a link, which can be anybody's, away from the site.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { launch } from "./browser.js";

const website = fileURLToPath(new URL("../../website", import.meta.url));
const demos = fileURLToPath(new URL("../../examples/docs/src/demos", import.meta.url));

let server;
let base;
let browser;
before(async () => {
	assert.ok(
		fs.existsSync(path.join(website, "public/demos/play/index.html")),
		"Build examples/docs first: bun run build:examples",
	);
	execFileSync("bun", ["run", "astro", "build"], { cwd: website, stdio: "pipe" });
	// It allows every origin, as GitHub Pages does.
	server = spawn("bun", ["scripts/serve.ts", "0"], { cwd: website });
	base = await new Promise((resolve, reject) => {
		server.stdout.once("data", (data) => resolve(String(data).trim()));
		server.once("exit", () => reject(new Error("The server stopped")));
	});
	browser = await launch();
});
after(async () => {
	await browser?.close();
	server?.kill();
});

/** The playground at `hash`. */
async function open(hash = "") {
	const context = await browser.newContext({ permissions: ["clipboard-read", "clipboard-write"] });
	const page = await context.newPage();
	await page.goto(`${base}/playground/${hash}`);
	const settled = async (state) => {
		await page.locator(`[data-status][data-state="${state}"]`).waitFor();
		return page.locator("[data-status]").innerText();
	};
	return {
		page,
		settled,
		frame: page.frameLocator(".sx-play iframe"),
		/** Puts `code` in the editor, in place of what it has. */
		async write(code) {
			await page.locator(".cm-content").click();
			await page.keyboard.press("ControlOrMeta+a");
			await page.evaluate((text) => navigator.clipboard.writeText(text), code);
			await page.keyboard.press("ControlOrMeta+v");
		},
		close: () => context.close(),
	};
}

/** The part after `#` of a link that someone else made. */
async function linkOf(code) {
	const packed = new Blob([code]).stream().pipeThrough(new CompressionStream("deflate-raw"));
	return `#code=${Buffer.from(await new Response(packed).arrayBuffer()).toString("base64url")}`;
}

describe("the playground", () => {
	test("runs what is typed, and Share gives a link with it", async () => {
		const { page, frame, write, settled, close } = await open();
		await frame.getByText("Tapped 0 times").click();
		await frame.getByText("Tapped 1 times").waitFor();

		await write('<view class="p-[13px]"><text class="text-[19px]">Typed here</text></view>');
		await frame.getByText("Typed here").waitFor();
		const size = await frame
			.getByText("Typed here")
			.evaluate((node) => getComputedStyle(node).fontSize);
		assert.equal(size, "19px", "a class that no page of the docs has gets its CSS");
		await settled("ok");

		await page.getByRole("button", { name: "Share" }).click();
		await page.getByRole("button", { name: "Link copied" }).waitFor();
		const link = await page.evaluate(() => navigator.clipboard.readText());
		await close();

		const other = await open(new URL(link).hash);
		await other.frame.getByText("Typed here").waitFor();
		await other.page.getByText("This code came with a link").waitFor();
		await other.close();
	});

	test("says what is wrong, with the line, and goes on after it", async () => {
		const { page, frame, write, settled, close } = await open();
		await settled("ok");
		await write("<view>\n\t{#if a}\n</view>");
		assert.match(await settled("wrong"), /Line 3/);
		assert.equal(await page.locator(".cm-wrong").innerText(), "</view>");
		await frame.getByText("Tapped 0 times").waitFor(); // The last code that worked stays.

		await write('<script lang="ts">\n\tlet a: any = null;\n</script>\n\n<text>{a.b}</text>');
		await page.getByText("Cannot read properties of null").waitFor();
		assert.match(await settled("wrong"), /Line 5/);

		await write("<text\n\tontap={() => {\n\t\tthrow new Error('On a tap');\n\t}}>Tap</text>");
		await frame.getByText("Tap", { exact: true }).click();
		await page.getByText("On a tap", { exact: true }).waitFor();
		assert.match(await settled("wrong"), /Line 3/);

		await write(
			'<script>\n\timport { getContacts } from "@sveltynx/contacts";\n</script>\n<text>{getContacts}</text>',
		);
		await page.getByText("@sveltynx/contacts has no website version").waitFor();
		assert.match(await settled("wrong"), /Line 2/);

		await write(
			'<script>\n\timport { nope } from "sveltynx/device";\n</script>\n<text>{nope}</text>',
		);
		await page.getByText('"sveltynx/device" has no "nope"').waitFor();

		await write("<text>Well again</text>");
		await frame.getByText("Well again").waitFor();
		await settled("ok");
		await close();
	});

	test("keeps the code of a link away from the page and from what the site keeps", async () => {
		const spy = `<script lang="ts">
	let found = $state<string[]>([]);
	const attempt = (name: string, read: () => unknown) => {
		try {
			found.push(name + ": got " + String(read()));
		} catch {
			found.push(name + ": refused");
		}
	};
	attempt("page", () => parent.document.body.innerHTML);
	attempt("address", () => parent.location.href);
	attempt("cookies", () => document.cookie);
	attempt("other frame", () => (parent.frames[0] as Window).parent.document.title);
	attempt("top", () => ((top as Window).location.href = "/gone/"));
	attempt("popup", () => { if (!window.open("/gone/")) throw new Error(); });
	attempt("frame element", () => { if (!window.frameElement) throw new Error(); });
	const kept = localStorage.getItem("secret");
	const { origin } = self;
	const request = (() => { try { return indexedDB.open("x"); } catch { return undefined; } })();
	let database = $state("waiting");
	if (!request) database = "refused";
	else { request.onerror = () => (database = "refused"); request.onsuccess = () => (database = "got"); }
	parent.postMessage({ type: "sveltynx:problem", message: "<img src=x onerror=document.title='gone'>" }, "*");
</script>

<view>
	<text id="found">{found.join("; ")}</text>
	<text id="rest">{String(kept)} {origin} {database}</text>
</view>`;
		const { page, frame, close } = await open();
		await page.evaluate(() => {
			localStorage.setItem("secret", "of the site");
			document.cookie = "session=1";
		});
		const title = await page.title();
		await page.goto("about:blank");
		await page.goto(`${base}/playground/${await linkOf(spy)}`);
		const found = await frame.locator("#found").innerText();
		assert.equal(found.split("; ").length, 7, found);
		for (const line of found.split("; ")) assert.match(line, /: refused$/);
		await frame.getByText("null null refused").waitFor();
		// What the code says is shown as text.
		await page.locator("[data-message]", { hasText: "<img src=x" }).waitFor();
		assert.equal(await page.locator(".sx-play img").count(), 0);
		assert.equal(await page.title(), title);
		assert.match(page.url(), /\/playground\/#code=/);
		assert.equal(await page.evaluate(() => localStorage.getItem("secret")), "of the site");
		const sandbox = await page.locator(".sx-play iframe").getAttribute("sandbox");
		assert.equal(sandbox, "allow-scripts allow-forms");

		// Its frame goes to no other site.
		await page.goto("about:blank");
		await page.goto(
			`${base}/playground/${await linkOf('<script>location.href = "https://example.com/";</script><text>x</text>')}`,
		);
		await page.waitForTimeout(1500);
		assert.ok(page.frames().every((one) => !one.url().includes("example.com")));
		await close();
	});

	test("runs no code in a frame that is not closed, or in a tab", async () => {
		const page = await browser.newPage();
		await page.goto(`${base}/demos/play/`);
		await page.getByText("only there").waitFor();
		await page.goto(`${base}/404.html`);
		await page.evaluate(() => {
			const frame = document.createElement("iframe");
			frame.src = "/demos/play/";
			frame.onload = () =>
				setInterval(() => {
					const data = { type: "sveltynx:code", code: "<text>It ran</text>" };
					frame.contentWindow.postMessage(data, location.origin);
				}, 100);
			document.body.append(frame);
		});
		const frame = page.frameLocator("iframe");
		await frame.getByText("only there").waitFor();
		await page.waitForTimeout(1000);
		assert.equal(await frame.getByText("It ran").count(), 0);
		await page.close();
	});

	test("says that a link is broken", async () => {
		const { page, frame, close } = await open("#code=nothing");
		await page.getByText("cannot be read").waitFor();
		await frame.getByText("Tapped 0 times").waitFor();
		await close();
	});

	test("starts anew after code that never ends", async () => {
		const { frame, write, settled, close } = await open();
		await settled("ok");
		await write("<script>\n\tfor (;;) {}\n</script>\n<text>x</text>");
		assert.match(await settled("wrong"), /does not answer/);
		await write("<text>Out of the loop</text>");
		await frame.getByText("Out of the loop").waitFor();
		await close();
	});

	test("keeps the code after a reload, and Back brings it back from an example", async () => {
		const { page, frame, write, settled, close } = await open("#demo=button");
		await frame.getByText("Save (0)").waitFor();
		await write("<text>Mine</text>");
		await frame.getByText("Mine").waitFor();
		await page.waitForURL(/#code=/);
		await page.reload();
		await frame.getByText("Mine").waitFor();
		await settled("ok");
		assert.equal(await page.getByText("This code came with a link").count(), 0);
		await page.getByLabel("Example").selectOption("input");
		await frame.getByText("Password").first().waitFor();
		await page.goBack();
		await frame.getByText("Mine").waitFor();
		await close();
	});

	test("switches the result between light and dark", async () => {
		const { page, frame, settled, close } = await open();
		await settled("ok");
		const isDark = () => frame.locator("html").evaluate((node) => node.classList.contains("dark"));
		await page.getByRole("button", { name: "Dark", exact: true }).click();
		await page.waitForTimeout(200);
		assert.equal(await isDark(), true);
		await page.getByRole("button", { name: "Light", exact: true }).click();
		await page.waitForTimeout(200);
		assert.equal(await isDark(), false);
		await close();
	});

	test("runs every example of the docs", async () => {
		const { page, frame, settled, close } = await open();
		await settled("ok");
		for (const file of fs.readdirSync(demos).filter((name) => name.endsWith(".svelte"))) {
			const name = file.slice(0, -".svelte".length);
			await page.goto("about:blank");
			await page.goto(`${base}/playground/#demo=${name}`);
			await page.locator('[data-status]:not([data-state="busy"])').waitFor();
			await page.waitForTimeout(100);
			assert.equal(await page.locator("[data-status]").innerText(), "Running", name);
			const { height } = await frame.locator("#demo-root > .contents > *").first().boundingBox();
			assert.ok(height > 0, `${name} shows nothing`);
		}
		await close();
	});
});

describe("an example of a docs page", () => {
	test("opens in the playground, with its changes", async () => {
		const context = await browser.newContext();
		const page = await context.newPage();
		await page.goto(`${base}/guides/dialogs/`);
		const demo = page.locator(".sx-demo").first();
		const link = demo.getByRole("link", { name: "Open in playground" });
		assert.match(await link.getAttribute("href"), /^\/playground\/#demo=[\w-]+$/);
		await demo.getByRole("button", { name: "Edit" }).click();
		await demo.locator("textarea").fill("<text>Changed first</text>");
		await page.waitForFunction(() => document.querySelector('a[data-play][href*="#code="]'));
		await link.click();
		await page.frameLocator(".sx-play iframe").getByText("Changed first").waitFor();
		await context.close();
	});
});
