/**
 * Keeps the website's own files, so that it opens fast and without a connection. The phone's app does
 * not have this: its files are in the app.
 *
 * It keeps only what is the same for everybody: the built files, `static`, and the pages with
 * `prerender`. What the server makes for one user (its other pages, their data, forms, `/api`) always
 * comes from the server, and is never kept.
 */
import { version } from "$app/env";
import { assets, immutable, prerendered } from "$app/manifest";
import { self } from "$app/service-worker";

const CACHE = `app-${version}`;
/** A path of the website, which this file is at the root of. */
const at = (path: string) => new URL(path, location.href).pathname;
const OFFLINE = at("offline.html");

/** Files with a name that changes when they do. */
const built = new Set(immutable.map(({ path }) => at(path)));
const others = new Set([...assets, ...prerendered].map(({ path }) => at(path)));

self.addEventListener("install", (event) => {
	async function keep() {
		const cache = await caches.open(CACHE);
		await cache.addAll([...built]);
		// These keep their names, so ask the server whether the browser's copy is still right.
		await cache.addAll([...others].map((path) => new Request(path, { cache: "no-cache" })));
	}
	event.waitUntil(keep());
});

// This runs when no page of the version before is open any more, so nothing needs its files.
self.addEventListener("activate", (event) => {
	async function clean() {
		for (const name of await caches.keys()) if (name !== CACHE) await caches.delete(name);
	}
	event.waitUntil(clean());
});

self.addEventListener("fetch", (event) => {
	const { request } = event;
	const { origin, pathname } = new URL(request.url);
	if (request.method !== "GET" || origin !== location.origin) return;

	async function kept(path: string) {
		const cache = await caches.open(CACHE);
		return cache.match(path);
	}
	async function keptFirst() {
		return (await kept(pathname)) ?? fetch(request);
	}
	async function serverFirst() {
		try {
			return await fetch(request);
		} catch (error) {
			let answer = await kept(pathname);
			if (request.mode === "navigate") answer ??= await kept(OFFLINE);
			if (!answer) throw error;
			return answer;
		}
	}
	if (built.has(pathname)) event.respondWith(keptFirst());
	else if (request.mode === "navigate" || others.has(pathname)) event.respondWith(serverFirst());
});
