import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { environment, gradle } from "./android.js";
import type { ResolvedConfig } from "./config.js";

/** What proves to a store that an update is from the same people as the app. */
export interface Key {
	/** The keystore. */
	file: string;
	alias: string;
	password: string;
	keyPassword: string;
}

// The names that `android/app/build.gradle.kts` reads them by. A build server can set them itself.
const VARIABLES: Record<keyof Key, string> = {
	file: "SVELTYNX_KEYSTORE",
	password: "SVELTYNX_KEYSTORE_PASSWORD",
	alias: "SVELTYNX_KEY_ALIAS",
	keyPassword: "SVELTYNX_KEY_PASSWORD",
};

export const folderOf = (root: string) => path.join(root, "credentials");

/** The key from the environment, or else the one that `sveltynx key` made. */
export function findKey(root: string, env: NodeJS.ProcessEnv = process.env): Key | undefined {
	if (env[VARIABLES.file]) {
		const missing = [VARIABLES.password, VARIABLES.alias].filter((name) => !env[name]);
		if (missing.length)
			throw new Error(`${VARIABLES.file} is set, but not ${missing.join(" and ")}`);
		const password = String(env[VARIABLES.password]);
		return {
			file: path.resolve(root, String(env[VARIABLES.file])),
			alias: String(env[VARIABLES.alias]),
			password,
			keyPassword: env[VARIABLES.keyPassword] || password,
		};
	}
	const file = path.join(folderOf(root), "android.json");
	if (!fs.existsSync(file)) return undefined;
	const { keystore, alias, password, keyPassword } = JSON.parse(fs.readFileSync(file, "utf8"));
	if (!keystore || !alias || !password)
		throw new Error(`${file} needs a keystore, an alias and a password`);
	return {
		file: path.resolve(path.dirname(file), keystore),
		alias,
		password,
		keyPassword: keyPassword ?? password,
	};
}

/** A folder for files that must not or need not be in git, wherever the app's own rules are. */
export function privateFolder(folder: string): void {
	fs.mkdirSync(folder, { recursive: true });
	const rules = path.join(folder, ".gitignore");
	if (!fs.existsSync(rules)) fs.writeFileSync(rules, "*\n");
}

/** Runs Java's own tool for keys. Passwords go through the environment, where no one lists them. */
function keytool(args: string[], password: string): string {
	const env = { ...environment(), [VARIABLES.password]: password };
	const command = env.JAVA_HOME ? path.join(env.JAVA_HOME, "bin", "keytool") : "keytool";
	// Its words are in the computer's language, unless told otherwise.
	const { status, stdout, stderr, error } = spawnSync(command, ["-J-Duser.language=en", ...args], {
		env,
		encoding: "utf8",
	});
	if (error) throw error;
	if (status !== 0) throw new Error(`keytool failed: ${(stdout + stderr).trim()}`);
	return stdout;
}

const fromEnvironment = ["-storepass:env", VARIABLES.password];
const fingerprintIn = (text: string) => /SHA-?256: ([\dA-F:]{95})/.exec(text)?.[1];

/** The certificate's fingerprint, which Google Play shows too. */
export function fingerprint({ file, alias, password }: Key): string {
	if (!fs.existsSync(file)) throw new Error(`The key ${file} is not there`);
	const found = fingerprintIn(
		keytool(["-list", "-v", "-keystore", file, "-alias", alias, ...fromEnvironment], password),
	);
	if (!found) throw new Error(`${file} has no key with the name ${alias}`);
	return found;
}

/** Makes the key that uploads to Google Play are signed with. */
export function createKey(root: string, { id }: ResolvedConfig): void {
	const folder = folderOf(root);
	const [keystore, about] = [
		path.join(folder, "android.keystore"),
		path.join(folder, "android.json"),
	];
	for (const file of [keystore, about]) {
		if (fs.existsSync(file)) {
			throw new Error(
				`${file} is there already. An app that is in a store needs the key it has, so nothing was changed`,
			);
		}
	}
	privateFolder(folder);
	const key: Key = {
		file: keystore,
		alias: "upload",
		password: randomBytes(24).toString("hex"),
		keyPassword: "",
	};
	keytool(
		[
			"-genkeypair",
			...["-keystore", keystore, "-storetype", "PKCS12", "-alias", key.alias],
			...["-keyalg", "RSA", "-keysize", "4096", "-validity", "10000", "-dname", `CN=${id}`],
			...fromEnvironment,
		],
		key.password,
	);
	fs.chmodSync(keystore, 0o600);
	fs.writeFileSync(
		about,
		`${JSON.stringify({ keystore: path.basename(keystore), alias: key.alias, password: key.password }, null, "\t")}\n`,
		{ mode: 0o600 },
	);
	console.log(`
Made the key for Google Play in ${path.relative(root, folder)}/. Git leaves that folder out.

  Keep a copy of it somewhere safe, such as a password manager. Every update needs this key.
  Its fingerprint (SHA-256): ${fingerprint(key)}
`);
}

/** An address that only this computer or its network has, or one without encryption. */
export const isForDevelopment = (server: string) =>
	/^http:|\/\/(localhost|127\.|10\.0\.2\.2)/.test(server);

/** What a store would refuse, found before the build instead of after the upload. */
export function problems({ id, build, server }: ResolvedConfig): string[] {
	const found: string[] = [];
	if (/^com\.example\b/i.test(id))
		found.push(`Google Play does not take ids that start with com.example, such as "${id}"`);
	if (!Number.isInteger(build) || build < 1 || build > 2_100_000_000)
		found.push(`"build" must be a whole number from 1 to 2100000000, not ${build}`);
	if (isForDevelopment(server))
		found.push(`Phones out there cannot use "server": ${server}. It needs an https address`);
	return found;
}

/** Stops before the build if it could not be signed, or a store would refuse it. */
export function checkStore(root: string, config: ResolvedConfig): Key {
	const found = problems(config);
	if (found.length) throw new Error(found.join("\n"));
	const key = findKey(root);
	if (!key) {
		throw new Error(
			'There is no key to sign the app with. Run "sveltynx key" once, or get the credentials folder from who did',
		);
	}
	return key;
}

/**
 * Builds and signs what goes to Google Play, and the same app as a file to send to testers. For Meta
 * Quest it is one APK, which Meta's store takes.
 */
export function buildForStore(root: string, config: ResolvedConfig, key: Key, quest = false): void {
	const expected = fingerprint(key);
	const env = { ...environment() };
	for (const [name, variable] of Object.entries(VARIABLES)) env[variable] = key[name as keyof Key];
	gradle(root, quest ? ["assembleRelease"] : ["bundleRelease", "assembleRelease"], env, quest);

	const folder = path.join(root, "store");
	privateFolder(folder);
	const outputs = path.join(root, "android/app/build/outputs");
	const name = `${config.id}-${config.version}-${config.build}`;
	const apk = path.join(outputs, "apk/release/app-release.apk");
	const files: (readonly [string, string, string])[] = quest
		? [[apk, `${name}-quest.apk`, "for the Meta Horizon Store"]]
		: [
				[path.join(outputs, "bundle/release/app-release.aab"), `${name}.aab`, "for Google Play"],
				[apk, `${name}.apk`, "to send to testers"],
			];
	const old = oldLibraries(fs.readFileSync(apk));
	if (old.length) {
		throw new Error(
			`Google Play refuses libraries that are not made for memory pages of 16 KB. Update or remove what brings these:\n${old.map((file) => `  ${file}`).join("\n")}`,
		);
	}
	const again = fs.existsSync(path.join(folder, files[0]?.[1] ?? ""));
	const lines = files.map(([from, name, use]) => {
		const actual = fingerprintIn(signatureOf(from, env));
		if (actual !== expected) {
			throw new Error(
				`${from} is not signed with your key. Is the part with SVELTYNX_KEYSTORE in android/app/build.gradle.kts?`,
			);
		}
		fs.copyFileSync(from, path.join(folder, name));
		const size = (fs.statSync(from).size / 1e6).toFixed(1);
		return `  store/${name}  ${size} MB, ${use}`;
	});
	console.log(`\nSigned and checked:\n\n${lines.join("\n")}\n`);
	if (again) {
		console.warn(
			`There was one with "build": ${config.build} already. ${quest ? "A store" : "Google Play"} takes each number once, so raise it if that one was uploaded\n`,
		);
	}
}

/**
 * Native libraries that do not work on phones with memory pages of 16 KB. Google Play refuses an app
 * with one. An app has its libraries as they are, not packed, so they can be read where they lie.
 */
export function oldLibraries(app: Buffer): string[] {
	const found: string[] = [];
	// The list of files is at the end: how many, and where it starts.
	const end = app.lastIndexOf("PK\x05\x06", undefined, "latin1");
	let entry = app.readUInt32LE(end + 16);
	for (let left = app.readUInt16LE(end + 10); left > 0; left--) {
		const [packed, name] = [app.readUInt16LE(entry + 10), app.readUInt16LE(entry + 28)];
		const file = app.toString("utf8", entry + 46, entry + 46 + name);
		const local = app.readUInt32LE(entry + 42);
		entry += 46 + name + app.readUInt16LE(entry + 30) + app.readUInt16LE(entry + 32);
		// Only phones with 64 bits have such pages.
		if (packed || !/^lib\/(arm64-v8a|x86_64)\/.*\.so$/.test(file)) continue;
		const library = app.subarray(
			local + 30 + app.readUInt16LE(local + 26) + app.readUInt16LE(local + 28),
		);
		const [headers, size] = [Number(library.readBigUInt64LE(32)), library.readUInt16LE(54)];
		for (let index = 0; index < library.readUInt16LE(56); index++) {
			const header = headers + index * size;
			const isLoaded = library.readUInt32LE(header) === 1;
			if (isLoaded && library.readBigUInt64LE(header + 48) < 16384n) {
				found.push(file);
				break;
			}
		}
	}
	return found;
}

/** Who signed a file. An app has its signature in another place than a bundle. */
function signatureOf(file: string, env: NodeJS.ProcessEnv): string {
	if (file.endsWith(".aab")) return keytool(["-printcert", "-jarfile", file], "");
	const tools = path.join(String(env.ANDROID_HOME), "build-tools");
	const newest = fs
		.readdirSync(tools)
		.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
		.at(-1);
	const { stdout } = spawnSync(
		path.join(tools, String(newest), process.platform === "win32" ? "apksigner.bat" : "apksigner"),
		["verify", "--print-certs", file],
		{ env, encoding: "utf8", shell: process.platform === "win32" },
	);
	// It writes the same number without colons.
	const digest = /SHA-256 digest: ([\da-f]{64})/.exec(stdout ?? "")?.[1];
	return digest ? `SHA256: ${digest.toUpperCase().match(/../g)?.join(":")}` : "";
}
