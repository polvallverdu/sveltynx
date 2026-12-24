import { expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { publishablePackages, ROOT } from "./packages.ts";

test("npm shows the TS mark for every package that can be imported", async () => {
	for (const { folder, manifest } of await publishablePackages()) {
		const { exports, types } = manifest as { exports?: Record<string, unknown>; types?: string };
		const main = exports?.["."] as { types?: string } | undefined;
		if (!main) continue;
		// npm looks at `types`, and not in `exports`.
		expect({ name: manifest.name, types }).toEqual({ name: manifest.name, types: main.types });
		const isBuilt = existsSync(path.join(folder, "dist"));
		if (isBuilt) expect(existsSync(path.join(folder, types as string))).toBe(true);
	}
});

test("every changeset names packages that exist, as one that does not stops the release", async () => {
	const names = (await publishablePackages()).map(({ manifest }) => manifest.name);
	const folder = path.join(ROOT, ".changeset");
	for (const file of readdirSync(folder).filter((name) => name.endsWith(".md"))) {
		const [, head = ""] = readFileSync(path.join(folder, file), "utf8").split(/^---$/m);
		for (const [, name] of head.matchAll(/^["']?([^"':\s]+)["']?:/gm))
			expect({ file, isPackage: names.includes(name as string) }).toEqual({
				file,
				isPackage: true,
			});
	}
});
