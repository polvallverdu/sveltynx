// The docs' live examples (examples/docs), as the website shows them: each one draws, and a page
// that holds one can change its code, its scheme and its theme.
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { launch } from "./browser.js";

const site = fileURLToPath(new URL("../../website/public", import.meta.url));
const demos = fileURLToPath(new URL("../../examples/docs/src/demos", import.meta.url));
const names = fs
	.readdirSync(demos)
	.filter((file) => file.endsWith(".svelte"))
	.map((file) => file.slice(0, -".svelte".length));

const TYPES = {
	".html": "text/html",
	".js": "text/javascript",
	".css": "text/css",
	".json": "application/json",
	".svg": "image/svg+xml",
	".png": "image/png",
};

// A page of the docs, reduced to what talks to an example.
const holder = `<!doctype html><link rel="icon" href="data:,">
<iframe id="frame" src="/demos/button/?scheme=light" style="width: 390px; height: 700px"></iframe>
<script>
	window.heights = [];
	addEventListener("message", (event) => {
		if (event.data?.type === "sveltynx:height") window.heights.push(event.data.height);
		if (event.data?.type === "sveltynx:ready") window.ready = true;
	});
	window.send = (message) => document.getElementById("frame").contentWindow.postMessage(message, location.origin);
</script>`;

let server;
let base;
let browser;
before(async () => {
	assert.ok(
		fs.existsSync(path.join(site, "demos/index.html")),
		"Build examples/docs first: bun run build:examples",
	);
	server = http.createServer((request, response) => {
		const { pathname } = new URL(request.url, "http://localhost");
		if (pathname === "/holder.html") {
			response.setHeader("content-type", "text/html");
			response.end(holder);
			return;
		}
		let file = path.join(site, decodeURIComponent(pathname));
		if (pathname.endsWith("/")) file = path.join(file, "index.html");
		if (!file.startsWith(site) || !fs.existsSync(file)) {
			response.writeHead(404).end();
			return;
		}
		response.setHeader("content-type", TYPES[path.extname(file)] ?? "application/octet-stream");
		response.end(fs.readFileSync(file));
	});
	await new Promise((resolve) => server.listen(0, resolve));
	base = `http://localhost:${server.address().port}`;
	browser = await launch();
});
after(async () => {
	await browser?.close();
	server?.close();
});

describe("each example", () => {
	test("draws without an error", async () => {
		const page = await browser.newPage({ viewport: { width: 390, height: 700 } });
		const problems = [];
		page.on("pageerror", (error) => problems.push(`${page.url()}: ${error.message}`));
		for (const name of names) {
			await page.goto(`${base}/demos/${name}/`, { waitUntil: "networkidle" });
			const { height } = await page.locator("#demo-root").boundingBox();
			assert.ok(height > 10, `${name} shows nothing`);
		}
		await page.close();
		assert.deepEqual(problems, []);
	});
});

describe("an example in a docs page", () => {
	let page;
	let frame;
	before(async () => {
		page = await browser.newPage();
		await page.goto(`${base}/holder.html`, { waitUntil: "networkidle" });
		await page.waitForFunction(() => window.ready);
		frame = page.frameLocator("#frame");
	});
	after(() => page.close());

	test("says how tall it is", async () => {
		await page.waitForFunction(() => window.heights.length > 0);
		const height = await page.evaluate(() => window.heights.at(-1));
		assert.ok(height > 300 && height < 700, `height ${height}`);
	});

	test("runs code that was changed in the page", async () => {
		const code = fs
			.readFileSync(path.join(demos, "button.svelte"), "utf8")
			.replace(">Secondary<", ">Changed in the page<");
		await page.evaluate((code) => window.send({ type: "sveltynx:code", code }), code);
		await frame.getByText("Changed in the page").waitFor({ timeout: 15000 });
		await frame.getByText(/Save \(0\)/).click();
		await frame.getByText(/Save \(1\)/).waitFor();
	});

	test("hears a long press of a mouse and of a finger, and no tap after it", async () => {
		const code = `<script>
	import { Button, ScrollView, Text, View } from '@sveltynx/kit/components';
	let said = $state([]);
	const say = (what) => said.push(what);
	const rest = { onlongpress: () => say('spread held'), ontap: () => say('spread tap') };
</script>
<View ontap={() => say('tap')} onlongpress={(event) => say('held at ' + event.clientX)}><Text>Component</Text></View>
<view ontap={() => say('tap')} onlongpress={() => say('held')}><text>Element</text></view>
<view {...rest}><text>Spread</text></view>
<Button ontap={() => say('tap')} onlongpress={() => say('held')}>Button</Button>
<View onlongpress={() => say('outer held')}><View ontap={() => say('inner tap')}><Text>Inner</Text></View></View>
<View ontap={() => say('tap')} onlongpress={undefined}><Text>Without</Text></View>
<a href="/nowhere" onlongpress={() => say('held')}><Text>Link</Text></a>
<ScrollView style="height: 80px"><View style="height: 400px" onlongpress={() => say('held')}><Text>Scrolls</Text></View></ScrollView>
<Text id="said">Said: {said.join(', ')}</Text>
<Button ontap={() => (said = [])}>Forget</Button>`;
		await page.evaluate((code) => window.send({ type: "sveltynx:code", code }), code);
		const target = (name) => frame.getByText(name, { exact: true });
		await target("Component").waitFor({ timeout: 15000 });
		const said = async (expected, message) => {
			// A tap that should not come has the time to.
			await page.waitForTimeout(100);
			assert.equal(await frame.locator("#said").innerText(), `Said: ${expected}`.trim(), message);
			await target("Forget").click();
		};
		const place = async (name) => {
			const { x, y, height } = await target(name).boundingBox();
			return { x: Math.round(x) + 5, y: y + height / 2 };
		};
		const cdp = await page.context().newCDPSession(page);
		await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true });
		const touch = (type, ...touchPoints) =>
			cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
		const pointers = {
			mouse: {
				down: async ({ x, y }) => {
					await page.mouse.move(x, y);
					await page.mouse.down();
				},
				move: ({ x, y }) => page.mouse.move(x, y),
				up: () => page.mouse.up(),
			},
			finger: {
				down: (at) => touch("touchStart", at),
				move: (at) => touch("touchMove", at),
				up: () => touch("touchEnd"),
			},
		};
		for (const [name, { down, move, up }] of Object.entries(pointers)) {
			const press = async (on, time) => {
				await down(await place(on));
				await page.waitForTimeout(time);
				await up();
			};
			for (const [on, held, tapped] of [
				["Component", "held at 5", "tap"],
				["Element", "held", "tap"],
				["Spread", "spread held", "spread tap"],
				["Button", "held", "tap"],
				["Inner", "outer held", "inner tap"],
				["Link", "held"],
			]) {
				await press(on, 700);
				await said(held, `${name} on ${on}`);
				if (!tapped) continue;
				await press(on, 50);
				await said(tapped, `${name} on ${on}, short`);
			}
			// It moved away, though it is still on the same element.
			const from = await place("Component");
			await down(from);
			await move({ x: from.x + 30, y: from.y });
			await page.waitForTimeout(700);
			await up();
			const after = await frame.locator("#said").innerText();
			assert.doesNotMatch(after, /held/, `${name} that moves`);
			await target("Forget").click();
		}
		// Without a handler a long tap is a tap.
		const { down, up } = pointers.mouse;
		await down(await place("Without"));
		await page.waitForTimeout(700);
		await up();
		await said("tap");
		// What is under the mouse scrolls away.
		await down(await place("Scrolls"));
		await page.mouse.wheel(0, 60);
		await page.waitForTimeout(700);
		await up();
		await said("");
		// Enter is still a tap after a long press.
		await down(await place("Component"));
		await page.waitForTimeout(700);
		await up();
		await frame.getByRole("button", { name: "Component" }).focus();
		await page.keyboard.press("Enter");
		await said("held at 5, tap");
		await cdp.detach();
	});

	test("says what is wrong with code that does not compile", async () => {
		await page.evaluate(() => window.send({ type: "sveltynx:code", code: "<view>{#if}</view>" }));
		await frame.locator(".bg-destructive-subtle").waitFor();
		const text = await frame.locator("#demo-root").innerText();
		assert.match(text, /Component/, "the last code that worked stays");
	});

	test("follows the page's scheme and theme", async () => {
		const html = frame.locator("html");
		await page.evaluate(() => window.send({ type: "sveltynx:scheme", scheme: "dark" }));
		await assertEventually(async () => (await html.getAttribute("class"))?.includes("dark"));
		await page.evaluate(() =>
			window.send({ type: "sveltynx:theme", css: ":root, .dark { --primary: #16a34a; }" }),
		);
		const primary = () =>
			html.evaluate((node) => getComputedStyle(node).getPropertyValue("--primary").trim());
		await assertEventually(async () => (await primary()) === "#16a34a");
	});
});

async function assertEventually(check, timeout = 5000) {
	const end = Date.now() + timeout;
	while (Date.now() < end) {
		if (await check()) return;
		await new Promise((resolve) => setTimeout(resolve, 100));
	}
	assert.fail("It did not happen in time");
}

test("a scroll-view says how far it scrolled", async () => {
	const page = await browser.newPage({ viewport: { width: 390, height: 700 } });
	await page.goto(`${base}/demos/scroll-events/?fit=screen`);
	await page.getByText("Scrolled 0").waitFor();
	await page.mouse.move(200, 300);
	await page.mouse.wheel(0, 240);
	await page.getByText("Scrolled 240").waitFor();
	await page.close();
});
