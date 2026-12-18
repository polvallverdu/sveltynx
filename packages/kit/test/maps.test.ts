import { afterAll, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { sveltynx } from "../src/index.js";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "sveltynx-plugin-maps-"));
afterAll(() => fs.rmSync(root, { recursive: true }));

/** An app with `@sveltynx/maps` and `maps` in its config as given. */
function app(name: string, maps: string) {
	const folder = path.join(root, name);
	fs.mkdirSync(path.join(folder, "node_modules/@sveltynx/maps"), { recursive: true });
	fs.writeFileSync(
		path.join(folder, "package.json"),
		JSON.stringify({ dependencies: { "@sveltynx/maps": "1" } }),
	);
	fs.writeFileSync(
		path.join(folder, "node_modules/@sveltynx/maps/package.json"),
		JSON.stringify({ sveltynx: { android: "android" } }),
	);
	fs.writeFileSync(path.join(folder, "sveltynx.config.js"), `export default { maps: ${maps} }`);
	return folder;
}

const defined = async (folder: string) => {
	const config = (await sveltynx().config({ root: folder })) as { define?: Record<string, string> };
	return JSON.parse(config.define?.__SVELTYNX_MAPS__ ?? "null");
};

test("the website draws with MapLibre unless the app chose Google", async () => {
	expect(await defined(app("plain", "{}"))).toEqual({ provider: "maplibre" });
});

test("Google's key for the web comes from the config or the environment", async () => {
	expect(
		await defined(app("config", `{ web: "google", googleMapsApiKey: { web: "from-config" } }`)),
	).toEqual({ provider: "google", googleMapsApiKey: "from-config" });
	const saved = process.env.GOOGLE_MAPS_WEB_API_KEY;
	process.env.GOOGLE_MAPS_WEB_API_KEY = "from-env";
	try {
		expect(await defined(app("env", `{ web: "google" }`))).toEqual({
			provider: "google",
			googleMapsApiKey: "from-env",
		});
	} finally {
		if (saved === undefined) delete process.env.GOOGLE_MAPS_WEB_API_KEY;
		else process.env.GOOGLE_MAPS_WEB_API_KEY = saved;
	}
});
