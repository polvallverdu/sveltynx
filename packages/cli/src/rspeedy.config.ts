import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { defineConfig, mergeRspeedyConfig } from "@lynx-js/rspeedy";
import { sveltynx } from "@sveltynx/build";
import { readConfig } from "./config.js";
import { PHONE_PORTS, runningPorts } from "./ports.js";

const root = process.cwd();
const { server } = await readConfig(root);

/** An app can add its own `lynx.config.js` on top. */
const file = path.join(root, "lynx.config.js");
const own = fs.existsSync(file) ? (await import(pathToFileURL(file).href)).default : {};

export default defineConfig(
	mergeRspeedyConfig(
		{
			environments: { lynx: {} },
			plugins: [sveltynx({ routes: { server } })],
			server: { port: runningPorts(root)?.native ?? PHONE_PORTS.native, strictPort: true },
			// The phone reaches this computer as its own localhost, through `adb reverse`.
			dev: { assetPrefix: `http://localhost:${PHONE_PORTS.native}/` },
			output: {
				distPath: { root: ".sveltynx/bundle" },
				// The installed app has the files in its own package.
				assetPrefix: "asset:///",
			},
		},
		own,
	),
);
