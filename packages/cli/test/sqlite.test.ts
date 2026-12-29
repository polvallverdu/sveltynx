import { afterAll, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { syncAndroid } from "../src/android.js";
import { readConfig } from "../src/config.js";
import { syncIos } from "../src/ios.js";
import { runtimeVersion } from "../src/updates.js";

const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "sveltynx-cli-sqlite-")));
afterAll(() => fs.rmSync(root, { recursive: true }));

/** What the real package says about itself. */
const { sveltynx } = JSON.parse(
	fs.readFileSync(new URL("../../../modules/sqlite/package.json", import.meta.url), "utf8"),
);

/** An app with `@sveltynx/sqlite`, and what its config says besides the name. */
async function app(own: string) {
	const folder = fs.mkdtempSync(path.join(root, "app-"));
	const files: Record<string, unknown> = {
		"sveltynx.config.js": `export default { name: "Data", id: "com.example.data", ${own} }`,
		"package.json": { dependencies: { "@sveltynx/sqlite": "1" } },
		"node_modules/@sveltynx/sqlite/package.json": { name: "@sveltynx/sqlite", sveltynx },
		"node_modules/@sveltynx/sqlite/ios/Database.swift": "",
		"node_modules/@sveltynx/sqlite/native/sveltynx_sqlite.c": "",
	};
	for (const [file, content] of Object.entries(files)) {
		const to = path.join(folder, file);
		fs.mkdirSync(path.dirname(to), { recursive: true });
		fs.writeFileSync(to, typeof content === "string" ? content : JSON.stringify(content));
	}
	const config = await readConfig(folder);
	syncAndroid(folder, config);
	syncIos(folder, config);
	const read = (file: string) => fs.readFileSync(path.join(folder, ".sveltynx", file), "utf8");
	return {
		properties: read("android/app.properties"),
		swift: read("ios/modules/Package.swift"),
		info: read("ios/Info.plist"),
		versions: (["android", "ios"] as const).map((one) => runtimeVersion(folder, config, one)),
	};
}

test("an app gets the SQLite that can encrypt only when it asks", async () => {
	const plain = await app("");
	expect(plain.properties).toContain("useSQLCipher=false\n");
	expect(plain.swift).toContain('name: "sveltynx_sqlite_c"');
	expect(plain.swift).not.toContain("SVELTYNX_SQLCIPHER");
	expect(plain.info).toContain("<key>ITSAppUsesNonExemptEncryption</key>\n\t<false/>");

	const encrypted = await app("sqlite: { useSQLCipher: true }");
	expect(encrypted.properties).toContain("useSQLCipher=true\n");
	expect(encrypted.swift).toContain(
		'.target(name: "sveltynx_sqlite_c", path: "Sources/sveltynx_sqlite_c", cSettings: [.define("SVELTYNX_SQLCIPHER")])',
	);
	// What Apple hears about encryption is not for the CLI to say then.
	expect(encrypted.info).not.toContain("ITSAppUsesNonExemptEncryption");
	// A bundle that opens databases with a key must not reach an app that cannot.
	expect(encrypted.versions[0]).not.toBe(plain.versions[0]);
	expect(encrypted.versions[1]).not.toBe(plain.versions[1]);

	const answered = await app(
		"sqlite: { useSQLCipher: true }, ios: { infoPlist: { ITSAppUsesNonExemptEncryption: false } }",
	);
	expect(answered.info).toContain("<key>ITSAppUsesNonExemptEncryption</key>\n\t<false/>");
});
