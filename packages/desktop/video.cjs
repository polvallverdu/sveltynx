const fs = require("node:fs/promises");
const { parseSubtitles } = require("./subtitles.cjs");
const { pathToFileURL } = require("node:url");

function failure(code, message) {
	return Object.assign(new Error(message), { nativeCode: code });
}

function createVideo(controls, files, config, notify) {
	const players = new Map();
	const subtitleLoads = new Map();
	let closed = false;
	let pending = Promise.resolve();
	let reading = false;
	let timer;

	function invoke(method, key, value) {
		return new Promise((resolve, reject) => {
			controls.videoRequest(JSON.stringify({ method, key, value }), (error, answer) => {
				try {
					if (error) throw new Error(error);
					const reply = JSON.parse(answer);
					if (reply.error) throw failure(reply.error.code, reply.error.message);
					resolve(reply.value);
				} catch (reason) {
					reject(reason);
				}
			});
		});
	}

	function sequence(run) {
		return (...args) => {
			const next = pending.then(() => {
				if (closed) throw failure("ERR_NO_SCREEN", "The video window closed");
				return run(...args);
			});
			pending = next.catch(() => {});
			return next;
		};
	}

	function publish(state) {
		const key = state.key;
		if (!players.has(key)) return;
		const snapshot = JSON.stringify(state);
		if (players.get(key) === snapshot) return;
		players.set(key, snapshot);
		notify(`Video.state:${key}`, state);
	}

	const poll = sequence(async () => {
		if (!players.size) return;
		const states = await invoke("poll", null, [...players.keys()]);
		for (const state of states) publish(state);
	});

	function clock() {
		if (!closed && players.size) {
			timer ??= setInterval(async () => {
				if (reading) return;
				reading = true;
				try {
					await poll();
				} catch (error) {
					if (!closed) console.error(error);
				} finally {
					reading = false;
				}
			}, 100);
			timer.unref();
		} else {
			clearInterval(timer);
			timer = undefined;
		}
	}

	async function resolveURL(address) {
		if (typeof address !== "string")
			throw failure("ERR_INVALID_ARGUMENT", "Expected a media source URL");
		if (/^(file|asset):/.test(address)) return pathToFileURL(await files.readableFile(address));
		const url = new URL(address, config.server);
		if (!["http:", "https:"].includes(url.protocol))
			throw failure("ERR_INVALID_ARGUMENT", "Expected an HTTP URL or app-local file");
		return url;
	}

	async function resolveSource(source) {
		if (!source) return null;
		let drm;
		if (source.drm) {
			if (source.drm.type !== "fairplay")
				throw failure("ERR_DRM_UNSUPPORTED", "macOS protected video uses FairPlay");
			const { licenseServer, certificateUrl, contentId, headers } = source.drm;
			if (!licenseServer || !certificateUrl)
				throw failure("ERR_DRM_OPTIONS", "FairPlay needs licenseServer and certificateUrl");
			const license = await resolveURL(licenseServer);
			const certificate = await resolveURL(certificateUrl);
			if (license.protocol === "file:")
				throw failure("ERR_DRM_OPTIONS", "FairPlay needs an HTTP(S) license server");
			drm = {
				licenseServer: license.href,
				certificateUrl: certificate.href,
				contentId: typeof contentId === "string" ? contentId : null,
				headers: Object.fromEntries(
					Object.entries(headers ?? {}).filter(([, value]) => typeof value === "string"),
				),
			};
		}
		if (["dash", "smoothStreaming"].includes(source.contentType))
			throw failure("ERR_VIDEO_UNSUPPORTED", "AVFoundation expects a progressive file or HLS");
		const url = await resolveURL(source.uri);
		const subtitles = (source.subtitles ?? []).map((track, index) => ({
			id: `outside:${index}`,
			language: typeof track.language === "string" ? track.language : null,
			label: typeof track.label === "string" ? track.label : null,
		}));
		return { uri: url.href, headers: source.headers ?? undefined, subtitles, drm };
	}

	async function subtitleText(address, origin, headers, signal) {
		const url = await resolveURL(address);
		const limit = 2_000_000;
		if (url.protocol === "file:") {
			const file = await fs.open(url, "r");
			try {
				if ((await file.stat()).size > limit) return "";
				return await file.readFile({ encoding: "utf8", signal });
			} finally {
				await file.close();
			}
		}
		const sendHeaders = url.origin === origin && headers ? headers : undefined;
		const response = await fetch(url, {
			headers: sendHeaders,
			redirect: sendHeaders ? "error" : "follow",
			signal,
		});
		if (!response.ok || !response.body) return "";
		const reader = response.body.getReader();
		const decoder = new TextDecoder();
		let size = 0;
		let text = "";
		try {
			for (;;) {
				const { value, done } = await reader.read();
				if (done) return text + decoder.decode();
				size += value.byteLength;
				if (size > limit) return "";
				text += decoder.decode(value, { stream: true });
			}
		} finally {
			await reader.cancel().catch(() => {});
		}
	}

	function loadSubtitles(key, revision, source, resolved) {
		subtitleLoads.get(key)?.abort();
		subtitleLoads.delete(key);
		if (closed || !source?.subtitles?.length) return;
		const controller = new AbortController();
		subtitleLoads.set(key, controller);
		const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)]);
		const origin = new URL(resolved.uri).origin;
		const install = sequence(async (tracks) => {
			if (subtitleLoads.get(key) === controller && players.has(key)) {
				await invoke("subtitles", key, { revision, tracks });
				subtitleLoads.delete(key);
			}
		});
		void Promise.all(
			source.subtitles.map(async ({ uri }, index) => {
				try {
					return {
						id: `outside:${index}`,
						cues: parseSubtitles(await subtitleText(uri, origin, source.headers, signal)),
					};
				} catch {
					return { id: `outside:${index}`, cues: [] };
				}
			}),
		)
			.then(install)
			.catch(() => {});
	}

	const methods = new Map([
		["$observe", () => undefined],
		["clearCache", () => undefined],
		["setCacheSize", () => undefined],
		[
			"create",
			sequence(async (key, source) => {
				if (!Number.isSafeInteger(key) || key <= 0 || players.has(key))
					throw failure("ERR_INVALID_ARGUMENT", "Expected a new video player key");
				const resolved = await resolveSource(source);
				const state = await invoke("create", key, { source: resolved, revision: 0 });
				players.set(key, null);
				clock();
				publish(state);
				loadSubtitles(key, 0, source, resolved);
			}),
		],
		[
			"replace",
			sequence(async (key, source, revision) => {
				if (!players.has(key)) throw failure("ERR_VIDEO_PLAYER", "The video player was released");
				const resolved = await resolveSource(source);
				publish(await invoke("replace", key, { source: resolved, revision }));
				loadSubtitles(key, revision, source, resolved);
			}),
		],
		[
			"release",
			sequence(async (key) => {
				if (!players.delete(key)) return;
				subtitleLoads.get(key)?.abort();
				subtitleLoads.delete(key);
				clock();
				await invoke("release", key);
			}),
		],
	]);
	for (const method of ["play", "pause", "seekBy", "replay", "set"]) {
		methods.set(
			method,
			sequence(async (key, value) => {
				if (!players.has(key)) throw failure("ERR_VIDEO_PLAYER", "The video player was released");
				if (method === "seekBy" && !Number.isFinite(value))
					throw failure("ERR_INVALID_ARGUMENT", "Expected a numeric seek offset");
				if (method === "set") {
					const checked = {};
					for (const key of ["currentTime", "volume", "playbackRate", "timeUpdateEventInterval"]) {
						if (Object.hasOwn(value, key)) {
							if (!Number.isFinite(value[key]))
								throw failure("ERR_INVALID_ARGUMENT", "Expected a numeric video setting");
							checked[key] = value[key];
						}
					}
					for (const key of ["loop", "muted", "preservesPitch", "staysActiveInBackground"]) {
						if (typeof value[key] === "boolean") checked[key] = value[key];
					}
					for (const key of [
						"maxResolution",
						"subtitleTrack",
						"preferredVideoTrack",
						"audioTrack",
					]) {
						if (Object.hasOwn(value, key)) {
							const option = value[key] === false ? null : value[key];
							if (option !== null && (typeof option !== "object" || Array.isArray(option)))
								throw failure("ERR_INVALID_ARGUMENT", "Expected a video track or resolution");
							checked[key] = option;
						}
					}
					value = checked;
				}
				publish(await invoke(method, key, value));
			}),
		);
	}
	return {
		methods,
		close() {
			closed = true;
			for (const controller of subtitleLoads.values()) controller.abort();
			subtitleLoads.clear();
			clock();
			void pending
				.then(() => {
					const keys = [...players.keys()];
					players.clear();
					if (keys.length) return invoke("releaseAll", null, keys);
				})
				.catch(console.error);
		},
	};
}

module.exports = { createVideo };
