import { createApp } from "sveltynx";
import App from "./App.svelte";
import { connectElements } from "./forms.js";
import { createRouter } from "./router.js";
import type { Manifest } from "./types.js";

/** Starts the app that `src/routes` describes. The build writes the manifest and calls this. */
export function start(manifest: Manifest): void {
	const router = createRouter(manifest);
	connectElements();
	createApp(App, { router }, { transformError: (error) => router.toAppError(error) });
	void router.start();
}
