import { defineConfig } from "@lynx-js/rspeedy";
import { sveltynx } from "@sveltynx/build";

export default defineConfig({
	source: { entry: { main: "./src/lynx.js" } },
	environments: { lynx: {}, web: {} },
	plugins: [sveltynx()],
});
