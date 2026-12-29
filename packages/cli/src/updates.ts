import { createHash } from "node:crypto";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import type { ResolvedConfig } from "./config.js";
import { findModules } from "./modules.js";

export type Platform = "android" | "ios";

/** What an app and its website say about a bundle. The native code of both platforms reads it. */
export interface Update {
	id: string;
	createdAt: number;
	/** Each file's SHA-256. */
	files: Record<string, string>;
}

const hash = (content: string | Uint8Array) => createHash("sha256").update(content).digest("hex");

/** What a build leaves behind, what Git ignores, and what only people read. */
const IGNORED =
	/^(\..*|build|DerivedData|node_modules|xcuserdata|swiftpm|local\.properties|package\.json|Package\.resolved|(README|LICENSE|CHANGELOG)(\.\w+)?)$/;

/** The files in a folder, by their path in it, with `/` on every computer. */
function list(folder: string, ignored?: RegExp): [name: string, file: string][] {
	if (!fs.existsSync(folder)) return [];
	return fs
		.readdirSync(folder)
		.filter((name) => !ignored?.test(name))
		.sort()
		.flatMap((name): [string, string][] => {
			const file = path.join(folder, name);
			if (!fs.statSync(file).isDirectory()) return [[name, file]];
			return list(file, ignored).map(([inner, file]) => [`${name}/${inner}`, file]);
		});
}

/** Git may give a text other line ends on Windows. */
function contentOf(file: string): Uint8Array {
	const bytes = fs.readFileSync(file);
	if (bytes.includes(0)) return bytes;
	return Buffer.from(bytes.toString("latin1").replaceAll("\r\n", "\n"), "latin1");
}

/** With these readers of codes the name of an app's native half stays what it was. */
const USUAL = { android: "zxing", ios: "apple" };

/**
 * Names the native half of the app. A bundle only runs in an app with the same one, as it may call
 * native code that another does not have.
 */
export function runtimeVersion(root: string, config: ResolvedConfig, platform: Platform): string {
	if (config.updates?.runtimeVersion) return config.updates.runtimeVersion;
	const library = createRequire(import.meta.url).resolve(`@sveltynx/${platform}/package.json`);
	const { infoPlist, entitlements } = config.ios;
	const parts: unknown[] = [
		platform === "ios"
			? { infoPlist, entitlements }
			: { firebase: Boolean(config.android.googleServicesFile) },
		...(config.media.scanner[platform] === USUAL[platform]
			? []
			: [{ scanner: config.media.scanner[platform] }]),
		// Without it the name stays what it was too.
		...(config.sqlite.useSQLCipher ? [{ useSQLCipher: true }] : []),
	];
	const add = (name: string, folder: string) => {
		for (const [inner, file] of list(folder, IGNORED))
			parts.push([`${name}/${inner}`, hash(contentOf(file))]);
	};
	add("library", path.dirname(library));
	add("app", path.join(root, platform));
	for (const { id, folder, manifest } of findModules(root)) {
		const about = manifest[platform];
		if (!about) continue;
		parts.push([id, about]);
		const { path: own, c } = typeof about === "string" ? { path: about, c: undefined } : about;
		for (const inner of [own, ...(c ? [c] : [])]) add(`${id}/${inner}`, path.join(folder, inner));
	}
	return hash(JSON.stringify(parts)).slice(0, 16);
}

/** Describes the bundle that was just built, in a file next to it, for the app to know it by. */
export function describeBundle(root: string, config: ResolvedConfig): Update | undefined {
	const folder = path.join(root, ".sveltynx/bundle");
	const file = path.join(folder, "update.json");
	fs.rmSync(file, { force: true });
	if (!config.updates) return undefined;
	const files = Object.fromEntries(
		list(folder).map(([name, file]) => [name, hash(fs.readFileSync(file))]),
	);
	const update = { id: hash(JSON.stringify(files)), createdAt: Date.now(), files };
	const runtime = {
		android: runtimeVersion(root, config, "android"),
		ios: runtimeVersion(root, config, "ios"),
	};
	fs.writeFileSync(file, JSON.stringify({ ...update, runtime }));
	console.log(`Updates reach Android apps ${runtime.android} and iOS apps ${runtime.ios}`);
	return update;
}

/**
 * Puts the bundle where the website's build takes it from. Installed apps look for
 * `<platform>-<runtime version>.json`, and then for the files it names by their SHA-256.
 */
export function prepareUpdate(root: string, config: ResolvedConfig): string | undefined {
	const folder = path.join(root, ".sveltynx/update");
	fs.rmSync(folder, { recursive: true, force: true });
	const update = describeBundle(root, config);
	if (!update) return undefined;
	fs.mkdirSync(path.join(folder, "files"), { recursive: true });
	for (const [name, sum] of Object.entries(update.files)) {
		fs.copyFileSync(path.join(root, ".sveltynx/bundle", name), path.join(folder, "files", sum));
	}
	for (const platform of ["android", "ios"] as const) {
		const name = `${platform}-${runtimeVersion(root, config, platform)}.json`;
		fs.writeFileSync(path.join(folder, name), JSON.stringify(update));
	}
	return folder;
}

/** Adds the update to a folder of another website, which serves it as `/_app/sveltynx/`. */
export function writeUpdate(root: string, config: ResolvedConfig, out: string): void {
	const folder = prepareUpdate(root, config);
	// What is there already stays, as apps with older native code may still look for theirs.
	if (folder) fs.cpSync(folder, out, { recursive: true });
}
