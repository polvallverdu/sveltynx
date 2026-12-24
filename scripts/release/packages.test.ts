import { expect, test } from "bun:test";
import { existsSync } from "node:fs";
import path from "node:path";
import { publishablePackages } from "./packages.ts";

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
