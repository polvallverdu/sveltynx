const { pathToFileURL } = require("node:url");

function failure(code, message) {
	return Object.assign(new Error(message), { nativeCode: code });
}

function createVideo(controls, files, config, notify) {
	const players = new Map();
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

	async function resolveSource(source) {
		if (!source) return null;
		if (typeof source.uri !== "string")
			throw failure("ERR_INVALID_ARGUMENT", "Expected a video source URL");
		if (source.drm)
			throw failure("ERR_DRM_UNSUPPORTED", "Protected video needs a desktop DRM provider");
		if (["dash", "smoothStreaming"].includes(source.contentType))
			throw failure("ERR_VIDEO_UNSUPPORTED", "AVFoundation expects a progressive file or HLS");
		let url;
		if (/^(file|asset):/.test(source.uri))
			url = pathToFileURL(await files.readableFile(source.uri));
		else {
			url = new URL(source.uri, config.server);
			if (!["http:", "https:"].includes(url.protocol))
				throw failure("ERR_INVALID_ARGUMENT", "Expected an HTTP URL or app-local file");
		}
		return { uri: url.href, headers: source.headers ?? undefined };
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
				const state = await invoke("create", key, {
					source: await resolveSource(source),
					revision: 0,
				});
				players.set(key, null);
				clock();
				publish(state);
			}),
		],
		[
			"replace",
			sequence(async (key, source, revision) => {
				if (!players.has(key)) throw failure("ERR_VIDEO_PLAYER", "The video player was released");
				publish(await invoke("replace", key, { source: await resolveSource(source), revision }));
			}),
		],
		[
			"release",
			sequence(async (key) => {
				if (!players.delete(key)) return;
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
							const option = value[key];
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
