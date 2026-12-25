// The motion page of the native modules' example in a browser: what `view-transition-name` moves.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import path from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { launch } from "./browser.js";

const PORT = 5196;
const example = fileURLToPath(new URL("../../examples/native", import.meta.url));
let server;
let browser;

before(async () => {
	server = spawn(process.execPath, [path.join(example, "build")], {
		env: { ...process.env, PORT, ORIGIN: `http://localhost:${PORT}` },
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

/** Opens the page, and holds each transition when it is ready. */
async function open(options) {
	const page = await browser.newPage({ viewport: { width: 390, height: 844 }, ...options });
	const errors = [];
	page.on("pageerror", (error) => errors.push(error.message));
	await page.addInitScript(() => {
		const start = document.startViewTransition.bind(document);
		const parts = () =>
			document
				.getAnimations()
				.filter(({ effect }) => effect?.pseudoElement?.startsWith("::view-transition"));
		document.startViewTransition = (change) => {
			const transition = start(change);
			// What starts it adds its own part once it is ready, too.
			window.held = transition.ready.then(
				() =>
					new Promise((resolve) =>
						setTimeout(() => {
							for (const one of parts()) one.pause();
							resolve(transition);
						}),
					),
			);
			return transition;
		};
		/** Goes to a part of the time, and tells where each name is. */
		window.seek = async (part) => {
			await window.held;
			const all = parts();
			const end = Math.max(...all.map(({ effect }) => effect.getComputedTiming().endTime));
			for (const one of all) one.currentTime = part * end;
			const places = {};
			for (const { effect } of all) {
				const name = /group\((.+)\)/.exec(effect.pseudoElement)?.[1];
				if (!name) continue;
				const { width, height, transform } = getComputedStyle(effect.target, effect.pseudoElement);
				const { e: x, f: y } = new DOMMatrix(transform);
				places[name] = [x, y, Number.parseFloat(width), Number.parseFloat(height)].map(Math.round);
			}
			return { places, end, motion: document.documentElement.dataset.sveltynxMotion };
		};
		window.finish = async () => {
			const transition = await window.held;
			for (const one of parts()) one.finish();
			await transition.finished;
			window.held = undefined;
		};
	});
	await page.goto(`http://localhost:${PORT}/motion`, { waitUntil: "networkidle" });
	const seek = async (part) => {
		// A page may have to load its code before it opens.
		await page.waitForFunction(() => Boolean(window.held));
		return page.evaluate((part) => window.seek(part), part);
	};
	const finish = () => page.evaluate(() => window.finish());
	/** How bright a point of the screen is, from 0 to 255. */
	const brightness = async (x, y) => {
		const shot = await page.screenshot({ clip: { x, y, width: 1, height: 1 } });
		return page.evaluate(
			async (url) => {
				const picture = await createImageBitmap(await (await fetch(url)).blob());
				const canvas = new OffscreenCanvas(1, 1).getContext("2d");
				canvas.drawImage(picture, 0, 0);
				return canvas.getImageData(0, 0, 1, 1).data[0];
			},
			`data:image/png;base64,${shot.toString("base64")}`,
		);
	};
	return { page, errors, seek, finish, brightness };
}

const names = (page) =>
	page.evaluate(
		() =>
			[...document.querySelectorAll('[style*="view-transition-name"]')].filter(
				(element) => getComputedStyle(element).viewTransitionName !== "none",
			).length,
	);

test("a card grows into its page, and goes back into the card", async () => {
	const { page, errors, seek, finish } = await open();
	const card = page.locator('[style*="trip-"]').nth(1);
	const box = await card.boundingBox();
	const start = [box.x, box.y, box.width, box.height].map(Math.round);
	const full = [0, 0, 390, 844];
	const name = await card.evaluate((element) => element.style.viewTransitionName);

	await card.click();
	const opening = await seek(0);
	assert.equal(opening.motion, "container");
	assert.equal(opening.end, 500);
	assert.deepEqual(opening.places[name], start);
	const [, y, width] = (await seek(0.3)).places[name];
	assert.ok(y < start[1] && y > 0 && width > start[2] && width < 390, `${y} ${width}`);
	assert.deepEqual((await seek(0.999)).places[name], full);
	await finish();

	await page.goBack();
	const closing = await seek(0);
	assert.equal(closing.motion, "container-back");
	assert.deepEqual(closing.places[name], full);
	assert.deepEqual((await seek(0.999)).places[name], start);
	await finish();
	assert.deepEqual(errors, []);
	await page.close();
});

test("the button becomes the sheet, and the page gets darker once", async () => {
	const { page, errors, seek, finish, brightness } = await open();
	assert.equal(await names(page), 0, "nothing has a name while nothing moves");
	const [x, y] = [195, 20];
	assert.equal(await brightness(x, y), 255);

	await page.getByLabel("New entry").click();
	const { places } = await seek(0);
	assert.deepEqual(places.new.slice(2), [64, 64]);
	const levels = [];
	for (const part of [0.1, 0.3, 0.6, 0.999]) {
		await seek(part);
		levels.push(await brightness(x, y));
	}
	assert.deepEqual(
		levels,
		levels.toSorted((a, b) => b - a),
		"it never gets brighter again",
	);
	await finish();
	// 40% black over white. Chrome drew it twice behind an element with a name.
	assert.equal(await brightness(x, y), 153);
	assert.ok(Math.abs(levels.at(-1) - 153) <= 1, String(levels));
	assert.equal(await names(page), 0);
	assert.deepEqual(errors, []);
	await page.close();
});

test("a page without a shared name comes from the right, and tabs push each other", async () => {
	const { page, errors, seek, finish } = await open();
	await page.getByText("Places", { exact: true }).click();
	assert.ok((await seek(0)).places["tab-line"]);
	const running = await page.evaluate(() =>
		document.getAnimations().map(({ animationName }) => animationName),
	);
	assert.ok(running.includes("sveltynx-in-right"), String(running));
	assert.ok(running.includes("sveltynx-out-left"), String(running));
	await finish();
	await page.getByText("Trips", { exact: true }).click();
	await seek(0);
	await finish();

	await page.getByText("Settings", { exact: true }).click();
	assert.equal((await seek(0)).motion, "forward");
	await finish();
	await page.goBack();
	assert.equal((await seek(0)).motion, "back");
	await finish();
	assert.deepEqual(errors, []);
	await page.close();
});

test("with less motion the page only fades", async () => {
	const { page, seek, finish } = await open({ reducedMotion: "reduce" });
	await page.locator('[style*="trip-"]').nth(1).click();
	const { motion, places } = await seek(0.5);
	assert.equal(motion, "reduced");
	assert.deepEqual(
		Object.keys(places).filter((name) => name !== "root"),
		[],
	);
	await finish();
	await page.close();
});
