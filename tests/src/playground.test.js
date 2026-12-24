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
async function open(hash = "#demo=home", options = {}) {
	const context = await browser.newContext({
		permissions: ["clipboard-read", "clipboard-write"],
		...options,
	});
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
		await frame.getByText("Robin 1", { exact: true }).waitFor();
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
		const own = path.join(demos, "../playground");
		const files = [demos, own].flatMap((folder) =>
			fs.readdirSync(folder).filter((name) => !name.startsWith("$")),
		);
		for (const file of files) {
			const name = file.replace(/\.svelte$/, "");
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

describe("the playground does not lose code", () => {
	const noise = (length) => {
		let text = "";
		for (let seed = 1; text.length < length; seed = (seed * 48271) % 2147483647) {
			text += seed.toString(36);
		}
		return text.slice(0, length);
	};

	test("typed a moment before another example is chosen, or the page reloads", async () => {
		const { page, frame, write, settled, close } = await open();
		await settled("ok");
		await write("<text>Just now</text>");
		await page.getByLabel("Example").selectOption("button");
		await frame.getByText("Save (0)").waitFor();
		await page.goBack();
		await frame.getByText("Just now").waitFor();
		await write("<text>Later</text>");
		await page.reload();
		await frame.getByText("Later").waitFor();
		// A new visit starts with an example, and has the last code at hand.
		await page.goto("about:blank");
		await page.goto(`${base}/playground/`);
		await frame.getByText("Robin 1", { exact: true }).waitFor();
		await page.getByRole("button", { name: "Open it" }).click();
		await frame.getByText("Later").waitFor();
		await page.goBack();
		await frame.getByText("Robin 1", { exact: true }).waitFor();
		await close();
	});

	test("that is too long for a link", async () => {
		const { page, frame, write, settled, close } = await open();
		await settled("ok");
		await write(`<!-- ${noise(210_000)} -->\n<text>Very long</text>`);
		await frame.getByText("Very long").waitFor();
		await page.getByRole("button", { name: "Share" }).click();
		await page.getByText("a link holds 200 kB").waitFor();
		await page.reload();
		await frame.getByText("Very long").waitFor();
		await write(`<!-- ${noise(60_000)} -->\n<text>Long</text>`);
		await frame.getByText("Long", { exact: true }).waitFor();
		await page.getByRole("button", { name: "Share" }).click();
		await page.getByText("some apps cut long links").waitFor();
		const link = await page.evaluate(() => navigator.clipboard.readText());
		await close();
		const other = await open(new URL(link).hash);
		await other.frame.getByText("Long", { exact: true }).waitFor();
		await other.close();
	});

	test("with a loop that starts at a tap, and one that ends late", async () => {
		const { page, frame, write, settled, close } = await open();
		await settled("ok");
		const loop = (
			test,
		) => `<view class="p-10" ontap={() => { const end = Date.now() + 9000; while (${test}); }}>
	<text>Tap</text>
</view>`;
		// Playwright would wait for the frame to answer, which it does not.
		const tap = async () => {
			const { x, y } = await frame.getByText("Tap", { exact: true }).boundingBox();
			void page.mouse.click(x + 5, y + 5).catch(() => {});
		};
		await write(loop("true"));
		await tap();
		assert.match(await settled("wrong"), /does not answer/);
		await write(loop("Date.now() < end"));
		await settled("ok");
		await tap();
		assert.match(await settled("wrong"), /does not answer/);
		assert.equal(await settled("ok"), "Running");
		await close();
	});

	test("that stopped the whole page: it does not start by itself", async () => {
		// Some browsers run the frame on the page's own thread. What is left then is this.
		const { page, frame, write, settled, close } = await open();
		await settled("ok");
		await write("<text>It stopped the page</text>");
		await frame.getByText("It stopped the page").waitFor();
		await page.waitForURL(/#code=/);
		await page.addInitScript(() => {
			if (window !== top || sessionStorage.getItem("seen")) return;
			sessionStorage.setItem("seen", "1");
			const code = "<text>It stopped the page</text>";
			sessionStorage.setItem("sveltynx:playground:trying", code);
		});
		await page.reload();
		assert.match(await settled("wrong"), /did not start/);
		assert.match(await page.locator(".cm-content").innerText(), /It stopped the page/);
		await page.getByRole("button", { name: "Restart" }).click();
		await frame.getByText("It stopped the page").waitFor();
		await close();
	});

	test("on a slow connection, which it does not take for a loop", async () => {
		const { page, frame, close } = await open("#what-works-here");
		const session = await page.context().newCDPSession(page);
		await session.send("Network.enable");
		await page.route("**/demos/_app/**", async (route) => {
			await new Promise((resolve) => setTimeout(resolve, 2500));
			await route.continue();
		});
		await page.goto("about:blank");
		await page.goto(`${base}/playground/#demo=home`);
		const states = [];
		const end = Date.now() + 60_000;
		while (Date.now() < end && !(await frame.getByText("Tapped 0 times").isVisible())) {
			states.push(await page.locator("[data-status]").innerText());
			await page.waitForTimeout(500);
		}
		await frame.getByText("Tapped 0 times").waitFor();
		assert.ok(
			states.every((state) => !/answer/.test(state)),
			states.join("\n"),
		);
		await close();
	});
});

describe("the playground's examples", () => {
	test("have several pages, that open and go back", async () => {
		const { page, frame, write, settled, close } = await open("#demo=navigation");
		await frame.getByText("Kyoto").click();
		await frame.getByText("This screen is /places/Kyoto").waitFor();
		await frame.getByText("Open Porto on top").click();
		await frame.getByText("This screen is /places/Porto").waitFor();
		await frame.getByLabel("Back").last().click();
		await frame.getByText("This screen is /places/Porto").waitFor({ state: "detached" });
		await frame.getByText("Go back").click();
		await frame.getByText("Opened 1 times").waitFor();
		assert.equal(await settled("ok"), "Running");

		// The line of an error is the one in the whole text.
		const code = `<!-- src/routes/+page.svelte -->
<a href="/next"><text>Next</text></a>
<!-- src/routes/next/+page.svelte -->
<script lang="ts">
	const nothing: any = null;
</script>
<text>{nothing.here}</text>`;
		await write(code);
		await frame.getByText("Next", { exact: true }).click();
		await page.getByText("Cannot read properties of null").waitFor();
		assert.match(await settled("wrong"), /Line 7/);
		await write(code.replace("{nothing.here}", "{#if}"));
		await page.waitForFunction(() =>
			/Line 7/.test(document.querySelector("[data-line]").textContent),
		);
		assert.match(await settled("wrong"), /Line 7/);
		await close();
	});

	test("say what is only on a phone, and what is wrong there", async () => {
		const { page, write, settled, close } = await open("#demo=birds");
		const native = page.getByRole("region", { name: "On a phone" });
		await native.getByText("elements only for the rows in sight").waitFor();
		await settled("ok");
		await write("<view>\n\t<div onclick={() => {}}>Hello</div>\n\tLoose\n</view>");
		await native.getByText("A phone does not draw <div>. Write <view>.").waitFor();
		await native.getByText("text outside of <text>").waitFor();
		await native.getByRole("button", { name: "Line 2" }).first().click();
		assert.match(await page.locator(".cm-activeLine").innerText(), /<div/);
		await close();
	});

	test("work with a keyboard only", async () => {
		const { page, frame, settled, close } = await open();
		await settled("ok");
		await page.locator(".cm-content").focus();
		await page.keyboard.press("ControlOrMeta+a");
		await page.keyboard.type("<text>By keyboard");
		await frame.getByText("By keyboard").waitFor();
		await page.keyboard.press("Escape");
		await page.keyboard.press("Tab");
		const focused = () => page.evaluate(() => document.activeElement?.textContent?.trim());
		assert.equal(await focused(), "Phone");
		await page.keyboard.press("Tab");
		await page.keyboard.press("Enter");
		const tablet = page.getByRole("button", { name: "Tablet" });
		assert.equal(await tablet.getAttribute("aria-pressed"), "true");
		assert.equal(await focused(), "Tablet");
		await page.keyboard.press("Tab");
		await page.keyboard.press("Tab");
		assert.equal(await focused(), "Landscape");
		await page.keyboard.press("Space");
		assert.equal(await page.getByLabel("Width").inputValue(), "1180");
		assert.equal(await focused(), "Landscape");
		await page.keyboard.press("Tab");
		await page.keyboard.press("Tab");
		await page.keyboard.press("Enter");
		assert.equal(await page.locator('[data-scheme="dark"]').getAttribute("aria-pressed"), "true");
		await page.keyboard.press("Tab");
		assert.equal(await focused(), "Restart");
		await close();
	});
});

describe("the preview's size", () => {
	/** Says what the frame is, and where it was touched. */
	const probe = `<script lang="ts">
	let taps = $state<string[]>([]);
	let name = $state("");
	const at = ({ clientX, clientY }: MouseEvent) => taps.push(Math.round(clientX) + "," + Math.round(clientY));
</script>
<View class="flex h-full flex-col" id="all" ontap={at as never}>
	<Text class="text-[11px] md:text-[22px] lg:text-[33px]" id="wide">Wide?</Text>
	<Text id="taps">{taps.join(" ")}</Text>
	<input id="name" class="w-full" bind:value={name} />
	<Text id="said">Name: {name}</Text>
	<ScrollView class="flex-1" id="rows">{#each { length: 200 } as _, row}<Text>Row {row}</Text>{/each}</ScrollView>
</View>
<style>#wide { color: rgb(1, 1, 1); } @media (min-width: 1200px) { #wide { color: rgb(2, 2, 2); } }</style>`.replace(
		"\n",
		'\n\timport { ScrollView, Text, View } from "@sveltynx/kit/components";\n',
	);
	const look = (frame) =>
		frame.locator("#wide").evaluate((node) => {
			const { fontSize, color } = getComputedStyle(node);
			return [innerWidth, fontSize, color];
		});
	/** Where a point of the frame is on the screen. */
	async function pointOf(page, x, y) {
		return page.locator(".sx-play iframe").evaluate(
			(node, [x, y]) => {
				const { left, top, width } = node.getBoundingClientRect();
				const scale = width / node.offsetWidth;
				return { x: left + x * scale, y: top + y * scale, scale };
			},
			[x, y],
		);
	}
	const middleOf = (frame, selector) =>
		frame.locator(selector).evaluate((node) => {
			const { left, top, width, height } = node.getBoundingClientRect();
			return [left + width / 2, top + height / 2];
		});

	test("is the frame's real width, and what runs in it goes on", async () => {
		const { page, frame, settled, close } = await open(await linkOf(probe));
		await settled("ok");
		const view = (name) => page.getByRole("button", { name, exact: true });
		assert.deepEqual(await look(frame), [390, "11px", "rgb(1, 1, 1)"]);
		await frame.locator("#name").fill("Ada");
		await view("Tablet").click();
		assert.deepEqual(await look(frame), [820, "22px", "rgb(1, 1, 1)"]);
		await view("Landscape").click();
		assert.deepEqual(await look(frame), [1180, "33px", "rgb(1, 1, 1)"]);
		await view("Desktop").click();
		assert.deepEqual(await look(frame), [1280, "33px", "rgb(2, 2, 2)"]);
		assert.equal(await view("Landscape").count(), 0);
		await frame.getByText("Name: Ada").waitFor();

		const field = page.getByLabel("Width");
		await field.fill("767");
		await field.press("Enter");
		assert.deepEqual(await look(frame), [767, "11px", "rgb(1, 1, 1)"]);
		assert.equal(await page.locator('[data-view][aria-pressed="true"]').count(), 0);
		await field.fill("5");
		await field.press("Enter");
		assert.equal(await field.inputValue(), "320");
		await frame.getByText("Name: Ada").waitFor();
		await close();
	});

	test("takes a mouse where it is, also when it is drawn smaller", async () => {
		const { page, frame, settled, close } = await open(`${await linkOf(probe)}&view=desktop`);
		await settled("ok");
		await page.locator(".sx-play__device").scrollIntoViewIfNeeded();
		const { x, y, scale } = await pointOf(page, 1000, 15);
		assert.ok(scale < 0.8, `It is drawn at ${scale}`);
		await page.mouse.click(x, y);
		const [tapX, tapY] = (await frame.locator("#taps").innerText()).split(",").map(Number);
		assert.ok(Math.abs(tapX - 1000) <= 2 && Math.abs(tapY - 15) <= 2, `${tapX}, ${tapY}`);

		const name = await pointOf(page, ...(await middleOf(frame, "#name")));
		await page.mouse.click(name.x, name.y);
		await page.keyboard.type("Grace");
		await frame.getByText("Name: Grace").waitFor();

		const rows = await pointOf(page, ...(await middleOf(frame, "#rows")));
		await page.mouse.move(rows.x, rows.y);
		await page.mouse.wheel(0, 300);
		await page.waitForTimeout(400);
		assert.ok((await frame.locator("#rows").evaluate((node) => node.scrollTop)) > 100);
		await close();
	});

	test("takes a drag in it where it is", async () => {
		const { page, frame, settled, close } = await open("#demo=motion&view=desktop");
		await settled("ok");
		await page.locator(".sx-play__device").scrollIntoViewIfNeeded();
		const slider = frame.getByRole("slider");
		const box = await slider.evaluate((node) => {
			const { left, top, width, height } = node.getBoundingClientRect();
			return { left, y: top + height / 2, width };
		});
		const value = () =>
			slider.evaluate((node) => Number(node.value ?? node.getAttribute("aria-valuenow")));
		const from = await pointOf(page, box.left + box.width * (20 / 180), box.y);
		const to = await pointOf(page, box.left + box.width * 0.75, box.y);
		await page.mouse.move(from.x, from.y);
		await page.mouse.down();
		await page.mouse.move(to.x, to.y, { steps: 8 });
		await page.mouse.up();
		assert.ok(Math.abs((await value()) - 135) < 5, `The slider is at ${await value()}`);
		await close();
	});

	test("takes a finger on a phone where it is", async () => {
		const { page, frame, settled, close } = await open(`${await linkOf(probe)}&view=tablet`, {
			viewport: { width: 390, height: 844 },
			hasTouch: true,
			isMobile: true,
		});
		await settled("ok");
		// Not at the top, where the site's header is over it.
		await page
			.locator(".sx-play__device")
			.evaluate((node) => node.scrollIntoView({ block: "center" }));
		const isWider = () =>
			page.evaluate(
				() => document.documentElement.scrollWidth > document.documentElement.clientWidth,
			);
		assert.equal(await isWider(), false, "The page does not scroll sideways");
		// Chrome moves a finger that is close to a field onto it, so not next to the one at the top.
		const { x, y, scale } = await pointOf(page, 600, 400);
		assert.ok(scale < 0.5, `It is drawn at ${scale}`);
		// A slow computer can lose a finger that comes right after the page scrolled.
		const tapped = frame.locator("#taps", { hasText: "," });
		for (let tries = 0; tries < 5 && !(await tapped.count()); tries++) {
			await page.touchscreen.tap(x, y);
			await tapped.waitFor({ timeout: 2000 }).catch(() => {});
		}
		const [tapX, tapY] = (await tapped.innerText()).split(" ")[0].split(",").map(Number);
		assert.ok(Math.abs(tapX - 600) <= 4 && Math.abs(tapY - 400) <= 4, `${tapX}, ${tapY}`);

		// A swipe, by the browser's own input.
		const rows = await pointOf(page, ...(await middleOf(frame, "#rows")));
		const session = await page.context().newCDPSession(page);
		const touch = (type, y) =>
			session.send("Input.dispatchTouchEvent", {
				type,
				touchPoints: type === "touchEnd" ? [] : [{ x: rows.x, y }],
			});
		await touch("touchStart", rows.y);
		for (let moved = 10; moved <= 100; moved += 10) {
			await touch("touchMove", rows.y - moved);
			await page.waitForTimeout(16);
		}
		await touch("touchEnd");
		await page.waitForTimeout(400);
		// 100 pixels of the screen are more in the frame.
		const scrolled = await frame.locator("#rows").evaluate((node) => node.scrollTop);
		assert.ok(scrolled > 150, `It scrolled ${scrolled}`);
		await close();
	});

	test("follows its edge, and the address has it after that", async () => {
		const { page, frame, settled, close } = await open("#demo=wide");
		await settled("ok");
		await frame.getByText("Kyoto").click();
		await frame.getByText("Tea in Uji").click();
		assert.equal(await frame.getByText("Lisbon").count(), 0);
		const edge = page.locator('[data-handle="-1"]');
		await edge.scrollIntoViewIfNeeded();
		const box = await edge.boundingBox();
		const y = box.y + box.height / 2;
		await page.mouse.move(box.x + 5, y);
		await page.mouse.down();
		await page.mouse.move(box.x + 5 - 100, y, { steps: 5 });
		assert.equal(await page.getByLabel("Width").inputValue(), "590");
		await page.mouse.move(box.x + 5 - 180, y, { steps: 5 });
		await page.mouse.up();
		assert.equal(await page.getByLabel("Width").inputValue(), "750");
		assert.match(page.url(), /#demo=wide&view=750$/);
		// Side by side now, with what was open.
		await frame.getByText("Lisbon").waitFor();
		await frame.getByText("Tea in Uji").waitFor();
		assert.equal(await frame.locator("html").evaluate(() => innerWidth), 750);
		// Over the frame too, where the pointer would be the frame's.
		const right = await page.locator('[data-handle="1"]').boundingBox();
		await page.mouse.move(right.x + 5, y);
		await page.mouse.down();
		await page.mouse.move(right.x + 5 - 60, y, { steps: 5 });
		await page.mouse.up();
		assert.ok(Number(await page.getByLabel("Width").inputValue()) < 650);
		await close();
	});

	test("stays after a change, a reload and another example, and is in the shared link", async () => {
		const { page, frame, write, settled, close } = await open();
		await settled("ok");
		const width = () => frame.locator("html").evaluate(() => innerWidth);
		await page.getByRole("button", { name: "Tablet" }).click();
		await write("<text>On a tablet</text>");
		await frame.getByText("On a tablet").waitFor();
		assert.equal(await width(), 820);
		await page.waitForURL(/#code=[\w-]+&view=tablet$/);
		await page.reload();
		await frame.getByText("On a tablet").waitFor();
		assert.equal(await width(), 820);
		await page.getByRole("button", { name: "Restart" }).click();
		await frame.getByText("On a tablet").waitFor();
		assert.equal(await width(), 820);
		await page.getByRole("button", { name: "Share" }).click();
		await page.getByRole("button", { name: "Link copied" }).waitFor();
		const link = await page.evaluate(() => navigator.clipboard.readText());
		await page.getByLabel("Example").selectOption("button");
		await frame.getByText("Save (0)").waitFor();
		assert.match(page.url(), /#demo=button&view=tablet$/);
		assert.equal(await width(), 820);
		await page.getByRole("button", { name: "Phone" }).click();
		assert.match(page.url(), /#demo=button$/);
		await close();

		const other = await open(new URL(link).hash);
		await other.frame.getByText("On a tablet").waitFor();
		assert.equal(await other.frame.locator("html").evaluate(() => innerWidth), 820);
		const tablet = other.page.getByRole("button", { name: "Tablet" });
		assert.equal(await tablet.getAttribute("aria-pressed"), "true");
		await other.close();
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
