import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { javaOf, tvBanner } from "./banner.js";
import { type AdaptiveIcon, type ResolvedConfig, readConfig } from "./config.js";
import {
	blank,
	circle,
	crop,
	draw,
	grayscale,
	type Image,
	isOpaque,
	parseColor,
	readPng,
	resize,
	round,
	silhouette,
	writePng,
} from "./image.js";

/** Files by their path, and what goes in them. */
export type Files = Map<string, Buffer | string>;

/** Android's screen densities, and pixels per dp in each. */
const DENSITIES = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };

/** Svelte's orange, which the icon is without a file. */
const ORANGE = parseColor("#ff3e00");

/** The circle on Android's 108 dp, as `icon` was before it was set. */
const defaultForeground = () => circle(432, 40 / 108, ORANGE);

const cache = new Map<string, Image>();
/** Reads a picture once, however many sizes are made of it. */
function read(file: string): Image {
	let image = cache.get(file);
	if (!image) {
		image = readPng(file);
		if (image.width !== image.height) {
			throw new Error(
				`${file} is ${image.width} by ${image.height} pixels. An icon has to be square`,
			);
		}
		cache.set(file, image);
	}
	return image;
}

/** The parts of an icon, with what is missing taken from `icon` and `iconBackground`. */
interface Parts {
	foreground: Image;
	backgroundColor: string;
	background?: Image | undefined;
	/** The shape of the themed icon, or none. */
	monochrome?: Image | undefined;
}

function parts(adaptive: AdaptiveIcon | undefined, config: ResolvedConfig): Parts {
	const file = adaptive?.foregroundImage ?? config.icon;
	const foreground = file ? read(file) : defaultForeground();
	const mono = adaptive?.monochromeImage;
	return {
		foreground,
		backgroundColor: adaptive?.backgroundColor ?? config.iconBackground,
		background: adaptive?.backgroundImage ? read(adaptive.backgroundImage) : undefined,
		// An opaque foreground would be a plain square, so then there is no themed icon.
		monochrome:
			mono === false
				? undefined
				: mono
					? read(mono)
					: isOpaque(foreground)
						? undefined
						: foreground,
	};
}

/** The whole icon: the background with the foreground on it, at `size` pixels for Android's 108 dp. */
function compose({ foreground, background, backgroundColor }: Parts, size: number): Image {
	const under = background
		? resize(background, size)
		: blank(size, size, parseColor(backgroundColor));
	return draw(under, foreground, 0, 0, size);
}

/** The part that a launcher shows of an adaptive icon, 72 of its 108 dp, as an older Android shows it. */
const visible = (whole: Image) => crop(whole, 72 / 108);

/**
 * An adaptive icon as Android's resources: a foreground, a background and a themed shape at each
 * density, and the whole as one picture for Android 7, which has no adaptive icons.
 */
function androidIcon(files: Files, name: string, icon: Parts) {
	const layers = [
		`\t<background android:drawable="${icon.background ? `@mipmap/${name}_background` : `@color/${name}_background`}" />`,
		`\t<foreground android:drawable="@mipmap/${name}_foreground" />`,
		...(icon.monochrome ? [`\t<monochrome android:drawable="@mipmap/${name}_monochrome" />`] : []),
	];
	files.set(
		`res/mipmap-anydpi-v26/${name}.xml`,
		`<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n${layers.join("\n")}\n</adaptive-icon>\n`,
	);
	if (!icon.background) {
		files.set(
			`res/values/${name}_background.xml`,
			`<resources>\n\t<color name="${name}_background">${icon.backgroundColor}</color>\n</resources>\n`,
		);
	}
	const whole = visible(compose(icon, 432));
	for (const [density, scale] of Object.entries(DENSITIES)) {
		const size = Math.round(108 * scale);
		const folder = `res/mipmap-${density}`;
		files.set(`${folder}/${name}_foreground.png`, writePng(resize(icon.foreground, size)));
		if (icon.background)
			files.set(`${folder}/${name}_background.png`, writePng(resize(icon.background, size)));
		if (icon.monochrome)
			files.set(
				`${folder}/${name}_monochrome.png`,
				writePng(silhouette(resize(icon.monochrome, size))),
			);
		files.set(`${folder}/${name}.png`, writePng(round(resize(whole, Math.round(48 * scale)), 0.2)));
	}
}

/** A shape for a quick action: on white, in the middle of the circle that the launcher shows. */
function glyph(image: Image): Image {
	const size = 432;
	const inner = Math.round(size * (44 / 108));
	return draw(blank(size, size), image, (size - inner) / 2, (size - inner) / 2, inner);
}

/** The resource names of Android's quick-action pictures, which shrinking must not remove. */
export const shortcutIconNames = (config: ResolvedConfig) => Object.keys(config.quickActions.icons);

/** The alias resource of an alternate icon. */
export const alternateIconName = (name: string) => `sveltynx_icon_${name.toLowerCase()}`;

/** Every picture of the Android app: its icon, the splash screen's, alternate icons, quick actions. */
export function androidIcons(
	config: ResolvedConfig,
	java = javaOf(),
	warn: (message: string) => void = console.warn,
): Files {
	const files: Files = new Map();
	const main = parts(config.android.adaptiveIcon, config);
	androidIcon(files, "ic_launcher", main);
	const { tv } = config.android;
	if (tv) {
		const banner = tvBanner({
			banner: tv.banner,
			icon: visible(compose(main, 432)),
			name: config.name,
			background: main.backgroundColor,
			java,
			warn,
		});
		files.set("res/drawable-xhdpi/sveltynx_banner.png", writePng(banner));
	}
	// Android 12's splash screen shows it at 240 dp. A smaller density scales it down.
	const splash = Math.min(960, Math.max(main.foreground.width, 432));
	files.set("res/drawable-xxxhdpi/sveltynx_icon.png", writePng(resize(main.foreground, splash)));
	for (const icon of config.alternateAppIcons) {
		if (icon.android) androidIcon(files, alternateIconName(icon.name), parts(icon.android, config));
	}
	for (const [name, icon] of Object.entries(config.quickActions.icons)) {
		const image = read(icon.foregroundImage);
		androidIcon(files, name, {
			foreground: icon.glyph ? glyph(image) : image,
			backgroundColor: icon.backgroundColor ?? "#ffffff",
		});
	}
	return files;
}

/** The icon of 1024 pixels, which has to be opaque, and its dark and tinted looks for iOS 18. */
function iosIcon(
	looks: { light?: string; dark?: string; tinted?: string } | undefined,
	fallback: Parts,
): { light: Image; dark?: Image; tinted?: Image } {
	const size = 1024;
	const flat = (image: Image) =>
		draw(blank(size, size, parseColor(fallback.backgroundColor)), image, 0, 0, size);
	if (looks?.light) {
		return {
			light: flat(read(looks.light)),
			...(looks.dark && { dark: resize(read(looks.dark), size) }),
			...(looks.tinted && { tinted: resize(read(looks.tinted), size) }),
		};
	}
	const light = compose(fallback, size);
	// A foreground with a clear background is all that the dark and tinted looks need.
	if (fallback.background || isOpaque(fallback.foreground)) {
		return {
			light,
			...(looks?.dark && { dark: resize(read(looks.dark), size) }),
			...(looks?.tinted && { tinted: resize(read(looks.tinted), size) }),
		};
	}
	const foreground = resize(fallback.foreground, size);
	return {
		light,
		dark: looks?.dark ? resize(read(looks.dark), size) : foreground,
		tinted: looks?.tinted ? resize(read(looks.tinted), size) : brighten(grayscale(foreground)),
	};
}

/** Stretches the grays so that the lightest is white, as iOS tints by lightness. */
function brighten(image: Image): Image {
	let top = 0;
	for (let i = 0; i < image.data.length; i += 4)
		if ((image.data[i + 3] as number) > 0) top = Math.max(top, image.data[i] as number);
	if (!top || top === 255) return image;
	const data = new Uint8Array(image.data);
	for (let i = 0; i < data.length; i += 4) {
		const gray = Math.round(((data[i] as number) * 255) / top);
		data.set([gray, gray, gray], i);
	}
	return { ...image, data };
}

const json = (value: unknown) => `${JSON.stringify(value, null, "\t")}\n`;
const author = { author: "xcode", version: 1 };

function appIconSet(files: Files, folder: string, icon: ReturnType<typeof iosIcon>) {
	const looks = [
		["icon.png", icon.light, undefined],
		["icon-dark.png", icon.dark, "dark"],
		["icon-tinted.png", icon.tinted, "tinted"],
	] as const;
	const images = [];
	for (const [file, image, look] of looks) {
		if (!image) continue;
		files.set(`${folder}/${file}`, writePng(image));
		images.push({
			...(look && { appearances: [{ appearance: "luminosity", value: look }] }),
			filename: file,
			idiom: "universal",
			platform: "ios",
			size: "1024x1024",
		});
	}
	files.set(`${folder}/Contents.json`, json({ images, info: author }));
}

/** The asset catalog's name of an alternate icon. */
export const iosAlternateIconName = (name: string) => `AppIcon-${name}`;

/** Every picture of the iOS app, in the asset catalog: icons, the splash screen's, quick actions. */
export function iosIcons(config: ResolvedConfig): Files {
	const files: Files = new Map();
	const main = parts(config.android.adaptiveIcon, config);
	const fallback = { ...main, monochrome: undefined };
	appIconSet(files, "AppIcon.appiconset", iosIcon(config.ios.icon, fallback));
	// The launch screen shows the image at its own size in points, so this is 360 pixels at 3x.
	files.set("SveltynxSplash.imageset/icon.png", writePng(resize(main.foreground, 360)));
	files.set(
		"SveltynxSplash.imageset/Contents.json",
		json({ images: [{ filename: "icon.png", idiom: "universal", scale: "3x" }], info: author }),
	);
	for (const icon of config.alternateAppIcons) {
		if (!icon.ios && !icon.android) continue;
		const own = icon.android ? parts(icon.android, config) : fallback;
		appIconSet(
			files,
			`${iosAlternateIconName(icon.name)}.appiconset`,
			iosIcon(icon.ios, { ...own, monochrome: undefined }),
		);
	}
	// Apple draws quick actions' pictures at 35 points, in the color of the text.
	for (const [name, icon] of Object.entries(config.quickActions.icons)) {
		const image = read(icon.foregroundImage);
		const images = [1, 2, 3].map((scale) => {
			const file = `${name}@${scale}x.png`;
			files.set(`${name}.imageset/${file}`, writePng(resize(image, 35 * scale)));
			return { filename: file, idiom: "universal", scale: `${scale}x` };
		});
		files.set(
			`${name}.imageset/Contents.json`,
			json({ images, info: author, properties: { "template-rendering-intent": "template" } }),
		);
	}
	return files;
}

/** Where the website has its icons and manifest. */
export const WEB_FOLDER = "_sveltynx";

/**
 * The website's files of the app in `root`, for the Vite plugin of `@sveltynx/kit`. Undefined when
 * it has no `sveltynx.config.js`.
 */
export async function readWebIcons(root: string): Promise<Files | undefined> {
	const names = ["sveltynx.config.js", "sveltynx.config.ts"];
	if (!names.some((name) => fs.existsSync(path.join(root, name)))) return undefined;
	return webIcons(await readConfig(root));
}

/** The website's icons and its manifest, which lists the quick actions that open a page. */
export function webIcons(config: ResolvedConfig): Files {
	const files: Files = new Map();
	const main = parts(config.android.adaptiveIcon, config);
	const whole = compose(main, 512);
	const shown = visible(whole);
	const ios = iosIcon(config.ios.icon, { ...main, monochrome: undefined }).light;
	const png = (name: string, image: Image) => files.set(`${WEB_FOLDER}/${name}`, writePng(image));
	png("favicon.png", round(resize(shown, 48), 0.2));
	png("apple-touch-icon.png", resize(ios, 180));
	png("icon-192.png", round(resize(shown, 192), 0.2));
	png("icon-512.png", round(resize(shown, 512), 0.2));
	png("icon-maskable-512.png", whole);
	const shortcuts = config.quickActions.actions
		.filter(
			(action) => typeof action.params?.href === "string" && action.params.href.startsWith("/"),
		)
		.map((action) => {
			const icon = action.icon ? config.quickActions.icons[action.icon] : undefined;
			let icons: unknown[] | undefined;
			if (icon && action.icon) {
				const image = read(icon.foregroundImage);
				const picture = round(
					visible(
						compose(
							{
								foreground: icon.glyph ? glyph(image) : image,
								backgroundColor: icon.backgroundColor ?? "#ffffff",
							},
							144,
						),
					),
					0.5,
				);
				png(`shortcut-${action.icon}.png`, picture);
				icons = [{ src: `shortcut-${action.icon}.png`, sizes: "96x96", type: "image/png" }];
			}
			return {
				name: action.title,
				short_name: action.title,
				...(action.subtitle && { description: action.subtitle }),
				// From the manifest's own folder, so that a `paths.base` of SvelteKit stays.
				url: `..${action.params?.href}`,
				...(icons && { icons }),
			};
		});
	const icon = (name: string, size: number, purpose?: string) => ({
		src: name,
		sizes: `${size}x${size}`,
		type: "image/png",
		...(purpose && { purpose }),
	});
	files.set(
		`${WEB_FOLDER}/manifest.webmanifest`,
		json({
			name: config.name,
			short_name: config.name,
			id: "../",
			start_url: "../",
			display: "standalone",
			background_color: config.splash.background,
			theme_color: config.splash.background,
			icons: [
				icon("icon-192.png", 192),
				icon("icon-512.png", 512),
				icon("icon-maskable-512.png", 512, "maskable"),
			],
			...(shortcuts.length && { shortcuts }),
		}),
	);
	return files;
}

/**
 * Writes the files into `folder`, and removes those it wrote before that are not among them. It makes
 * them only when what they come from changed, as that takes a second for a big icon.
 */
export function writeIcons(folder: string, key: unknown, make: () => Files): void {
	const record = path.join(folder, ".icons.json");
	const hash = crypto.createHash("sha256").update(JSON.stringify(key));
	for (const file of sources(key)) hash.update(fs.readFileSync(file));
	const digest = hash.digest("hex");
	const before = fs.existsSync(record)
		? (JSON.parse(fs.readFileSync(record, "utf8")) as { digest: string; files: string[] })
		: { digest: "", files: [] };
	if (
		before.digest === digest &&
		before.files.every((file) => fs.existsSync(path.join(folder, file)))
	)
		return;
	const files = make();
	for (const old of before.files)
		if (!files.has(old)) fs.rmSync(path.join(folder, old), { force: true });
	for (const [name, content] of files) {
		const file = path.join(folder, name);
		fs.mkdirSync(path.dirname(file), { recursive: true });
		const bytes = typeof content === "string" ? Buffer.from(content) : content;
		// Gradle and Xcode do their work again for a file with a new date.
		if (!fs.existsSync(file) || !fs.readFileSync(file).equals(bytes)) fs.writeFileSync(file, bytes);
	}
	fs.mkdirSync(folder, { recursive: true });
	fs.writeFileSync(record, JSON.stringify({ digest, files: [...files.keys()] }));
}

/** The files that a part of the config names: absolute paths to PNGs. */
function sources(value: unknown): string[] {
	if (typeof value === "string")
		return path.isAbsolute(value) && /\.png$/i.test(value) ? [value] : [];
	if (Array.isArray(value)) return value.flatMap(sources);
	if (value && typeof value === "object") return Object.values(value).flatMap(sources);
	return [];
}

/** What the pictures come from, for `writeIcons`. */
export const iconKey = (config: ResolvedConfig) => ({
	version: 1,
	icon: config.icon,
	iconBackground: config.iconBackground,
	adaptiveIcon: config.android.adaptiveIcon,
	ios: config.ios.icon,
	alternateAppIcons: config.alternateAppIcons,
	quickActions: config.quickActions,
	name: config.name,
	splash: config.splash,
	tv: config.android.tv,
});
