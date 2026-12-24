// Puts recordings of the apps into the two animated pictures of the README, in frames of phones and a
// browser. GitHub and npm play an animated WebP, and npm plays no video.
//
//   node website/scripts/record/readme.mjs hero android.mp4@1.8 web.mp4 ios.mp4 11 .github/readme/hero.webp
//   node website/scripts/record/readme.mjs phones a.mp4 b.mp4 c.mp4 d.mp4 9 .github/readme/native.webp
//
// `@1.8` starts a recording 1.8 seconds in. The number before the last is the length in seconds.
// `hero` wants the app doing the same on Android, in a browser of 1200 x 750 and on an iPhone. `phones`
// wants iOS, Android, iOS, Android. Needs ffmpeg with libwebp, and Google Chrome, which draws the frames.
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";

const { chromium } = createRequire(new URL("../../../tests/package.json", import.meta.url))(
	"playwright-core",
);

const FPS = 20;
const phone = (os, x, y, w) => ({
	os,
	x,
	y,
	w,
	h: 2 * Math.round((w * (os === "ios" ? 2622 / 1206 : 2400 / 1080)) / 2),
	r: Math.round(w * (os === "ios" ? 0.15 : 0.12)),
});
const LAYOUTS = {
	hero: {
		width: 1320,
		height: 690,
		glow: "radial-gradient(1000px 520px at 50% -8%,#c2410c 0%,#7c2d12 34%,#1c1210 74%,#120d0c 100%)",
		screens: [
			phone("android", 50, 150, 216),
			{ os: "web", x: 230, y: 82, w: 860, h: 538, r: 0 },
			phone("ios", 1054, 160, 216),
		],
	},
	phones: {
		width: 1320,
		height: 660,
		glow: "radial-gradient(1100px 560px at 50% 108%,#c2410c 0%,#7c2d12 34%,#1c1210 74%,#120d0c 100%)",
		screens: ["ios", "android", "ios", "android"].map((os, i) =>
			phone(os, 62 + i * 318, os === "ios" ? 57 : 51, 250),
		),
	},
};

const args = process.argv.slice(2);
const { width, height, glow, screens } = LAYOUTS[args[0]];
const out = args.at(-1);
const length = args.at(-2);
const clips = args.slice(1, -2).map((clip) => clip.split("@"));
if (clips.length !== screens.length)
	throw new Error(`${args[0]} wants ${screens.length} recordings`);

// --- The frames, as pictures. ---

const folder = mkdtempSync(path.join(tmpdir(), "readme-"));
const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage({ viewport: { width, height } });
async function draw(name, body, clip) {
	await page.setContent(`<style>* { margin: 0; box-sizing: border-box } body { overflow: hidden }
		div { position: absolute }</style>${body}`);
	const file = path.join(folder, `${name}.png`);
	await page.screenshot({ path: file, omitBackground: true, ...(clip && { clip }) });
	return file;
}
const box = (x, y, w, h, style) =>
	`<div style="left:${x}px;top:${y}px;width:${w}px;height:${h}px;${style}"></div>`;

const webs = screens.filter(({ os }) => os === "web");
const phones = screens.filter(({ os }) => os !== "web");
const back = await draw(
	"back",
	box(0, 0, width, height, `border-radius:28px;background:${glow}`) +
		webs
			.map(
				({ x, y, w, h }) =>
					box(
						x,
						y - 36,
						w,
						h + 36,
						"background:#232a27;border-radius:14px;box-shadow:0 30px 70px #000a",
					) +
					["#ff5f57", "#febc2e", "#28c840"]
						.map((color, i) =>
							box(x + 20 + i * 19, y - 24, 11, 11, `background:${color};border-radius:50%`),
						)
						.join("") +
					box(x + w / 2 - 130, y - 28, 260, 19, "background:#161b19;border-radius:7px"),
			)
			.join(""),
);
const bodies = await draw(
	"bodies",
	phones
		.map(({ x, y, w, h, r }) =>
			box(
				...[x - 8, y - 8, w + 16, h + 16],
				`background:#050505;border:1.5px solid #6b6b6b;border-radius:${r + 8}px;box-shadow:0 24px 60px #000c`,
			),
		)
		.join(""),
);
// The simulator records no camera.
const islands = await draw(
	"islands",
	phones
		.filter(({ os }) => os === "ios")
		.map(({ x, y, w }) =>
			box(x + w * 0.345, y + w * 0.04, w * 0.31, w * 0.088, "background:#000;border-radius:99px"),
		)
		.join(""),
);
const masks = [];
for (const [i, { os, w, h, r }] of screens.entries()) {
	const corners = os === "web" ? "0 0 14px 14px" : `${r}px`;
	const white = box(0, 0, w, h, `background:#fff;border-radius:${corners}`);
	masks.push(
		await draw(`mask-${i}`, box(0, 0, w, h, "background:#000") + white, {
			x: 0,
			y: 0,
			width: w,
			height: h,
		}),
	);
}
await browser.close();

// --- The recordings, in their frames. ---

const still = (file) => ["-loop", "1", "-framerate", `${FPS}`, "-t", length, "-i", file];
const n = screens.length;
const filters = screens.map(
	// The last picture of a recording stays if it is shorter than the others.
	({ w, h }, i) =>
		`[${i}]fps=${FPS},scale=${w}:${h}:flags=lanczos,tpad=stop_mode=clone:stop_duration=${length},trim=duration=${length},setpts=PTS-STARTPTS,format=yuva444p[v${i}];` +
		`[${n + i}]format=gray[m${i}];[v${i}][m${i}]alphamerge[s${i}]`,
);
let under = `${2 * n}`;
const put = (what, x, y) => {
	const name = `l${filters.length}`;
	filters.push(`[${under}][${what}]overlay=${x}:${y}:format=auto[${name}]`);
	under = name;
};
for (const [i, { os, x, y }] of screens.entries()) if (os === "web") put(`s${i}`, x, y);
put(2 * n + 1, 0, 0);
for (const [i, { os, x, y }] of screens.entries()) if (os !== "web") put(`s${i}`, x, y);
put(2 * n + 2, 0, 0);
filters.push(`[${under}]format=yuva420p[out]`);

execFileSync(
	"ffmpeg",
	[
		...["-loglevel", "error", "-y"],
		...clips.flatMap(([file, start = "0"]) => ["-ss", start, "-t", length, "-i", file]),
		...[...masks, back, bodies, islands].flatMap(still),
		...["-filter_complex", filters.join(";"), "-map", "[out]", "-t", length],
		...["-c:v", "libwebp_anim", "-loop", "0", "-compression_level", "6"],
		...["-quality", process.env.QUALITY ?? "68", out],
	],
	{ stdio: "inherit" },
);
rmSync(folder, { recursive: true });
