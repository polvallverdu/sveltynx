// The camera of the native modules' example on a website, with a film of codes as the camera.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";
import { launch } from "./browser.js";

const PORT = 5196;
const url = `http://localhost:${PORT}/camera`;
const example = fileURLToPath(new URL("../../examples/native", import.meta.url));
const folder = fs.mkdtempSync(path.join(os.tmpdir(), "sveltynx-camera-"));
const film = path.join(folder, "codes.y4m");
let server;
let browser;

/**
 * The gray pixels of `codes.png`, which has no filters. The view shows the middle of the camera's
 * picture, so the QR code and the one under it go there from the left.
 */
function readPicture(file) {
	const bytes = fs.readFileSync(file);
	const width = bytes.readUInt32BE(16);
	const height = bytes.readUInt32BE(20);
	const start = bytes.indexOf("IDAT");
	const rows = zlib.inflateSync(
		bytes.subarray(start + 4, start + 4 + bytes.readUInt32BE(start - 4)),
	);
	const pixels = Buffer.alloc(width * height, 255);
	for (let y = 0; y < height; y++) {
		const row = y * (width + 1) + 1;
		rows.copy(pixels, y * width + 210, row, row + 220);
	}
	return { width, height, pixels };
}

before(async () => {
	// The codes are there for 3 seconds, and gone for 2. Chrome plays it again and again.
	const { width, height, pixels } = readPicture(path.join(example, "src/routes/camera/codes.png"));
	const colors = Buffer.alloc((width * height) / 2, 128);
	const frame = (light) => Buffer.concat([Buffer.from("FRAME\n"), light, colors]);
	const [shown, empty] = [frame(pixels), frame(Buffer.alloc(width * height, 200))];
	const frames = Array.from({ length: 50 }, (_, at) => (at < 30 ? shown : empty));
	const head = Buffer.from(`YUV4MPEG2 W${width} H${height} F10:1 Ip A1:1 C420\n`);
	fs.writeFileSync(film, Buffer.concat([head, ...frames]));

	server = spawn(process.execPath, [path.join(example, "build")], {
		env: { ...process.env, PORT, ORIGIN: `http://localhost:${PORT}` },
		stdio: ["ignore", "pipe", "inherit"],
	});
	await new Promise((resolve, reject) => {
		server.stdout.once("data", resolve);
		server.once("exit", () => reject(new Error("The server did not start")));
	});
	browser = await launch([
		"--use-fake-device-for-media-stream",
		`--use-file-for-fake-video-capture=${film}`,
	]);
});
after(async () => {
	await browser?.close();
	server?.kill();
	fs.rmSync(folder, { recursive: true, force: true });
});

async function open(permissions, script) {
	const context = await browser.newContext({ viewport: { width: 390, height: 900 }, permissions });
	const page = await context.newPage();
	if (script) await page.addInitScript(script);
	const log = [];
	const files = [];
	page.on("request", (request) => files.push(new URL(request.url()).pathname));
	const hosts = new Set();
	page.on("pageerror", (error) => log.push(`broken ${error.message}`));
	page.on("console", (message) => log.push(message.text()));
	page.on("request", (request) => hosts.add(new URL(request.url()).host || "here"));
	const until = async (pattern, time = 15_000) => {
		for (const end = Date.now() + time; Date.now() < end; await page.waitForTimeout(50)) {
			const found = log.find((line) => pattern.test(line));
			if (found) return found;
		}
		throw new Error(`No ${pattern} in\n${log.join("\n")}`);
	};
	await page.goto(url);
	return { context, page, log, hosts, files, until };
}
const scans = (log) =>
	log
		.filter((line) => line.includes("scanned"))
		.map((line) => JSON.parse(line.slice(line.indexOf("{"))));
const isOn = (page) =>
	page.evaluate(() => Boolean(document.querySelector("video")?.srcObject?.getVideoTracks()[0]));

test("the checks of the page hold in a browser", async () => {
	const { context, until, hosts, files } = await open(["camera"]);
	assert.match(await until(/CHECK DONE/), / 0 failed/);
	assert.ok(files.some((file) => file.endsWith(".wasm")));
	// The reader in WebAssembly comes with the website. "here" is for data: and blob:.
	hosts.delete("here");
	assert.deepEqual([...hosts], [`localhost:${PORT}`]);
	await context.close();
});

test("a code is told once while it is in sight, and again when it comes back", async () => {
	const { context, page, log, until } = await open(["camera"]);
	await page.getByText("Open the camera").click();
	await until(/ready/);
	await until(/scanned 1 /);
	await page.waitForTimeout(1500);
	const first = scans(log);
	assert.deepEqual(first.map(({ data }) => data).sort(), [
		"4006381333931",
		"http://192.168.1.137:5173",
	]);
	const box = await page.locator("video").boundingBox();
	for (const { bounds } of first) {
		assert.ok(
			bounds.origin.x >= 0 && bounds.origin.x + bounds.size.width <= box.width,
			JSON.stringify(bounds),
		);
	}
	await until(/scanned 3 /);

	await page.getByText("Turn off").click();
	await page.waitForTimeout(200);
	assert.equal(await isOn(page), false);
	await page.getByText("Turn on").click();
	await page.waitForTimeout(500);
	assert.equal(await isOn(page), true);
	const track = await page.evaluateHandle(
		() => document.querySelector("video").srcObject.getVideoTracks()[0],
	);
	await page.getByText("Another page").click();
	await page.waitForURL(/element/);
	// The old page goes when the transition starts, a moment after the address changed.
	await page.waitForFunction(({ readyState }) => readyState === "ended", track, { timeout: 2000 });
	assert.deepEqual(
		log.filter((line) => line.startsWith("broken")),
		[],
	);
	await context.close();
});

test("without the permission it says why", async () => {
	const { context, page, until } = await open([]);
	await page.getByText("Open the camera").click();
	assert.match(await until(/permission/), /"granted":false/);
	await until(/error The user did not let the app use the camera/);
	await context.close();
});

test("the browser's own reader is used where it knows the types", async () => {
	const { context, page, files, until } = await open(["camera"], () => {
		const cornerPoints = [200, 300, 300, 200].map((x, at) => ({ x, y: at < 2 ? 200 : 300 }));
		globalThis.BarcodeDetector = class {
			static getSupportedFormats = async () =>
				"aztec code_128 data_matrix ean_13 ean_8 pdf417 qr_code upc_a".split(" ");
			detect = async () => [{ format: "qr_code", rawValue: "its own", cornerPoints }];
		};
	});
	await page.getByText("Open the camera").click();
	await until(/scanned 1 .*its own/);
	assert.deepEqual(
		files.filter((file) => file.endsWith(".wasm")),
		[],
	);
	await context.close();
});
