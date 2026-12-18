const { randomUUID } = require("node:crypto");
const { pathToFileURL } = require("node:url");

function failure(code, message) {
	return Object.assign(new Error(message), { nativeCode: code });
}

function number(value, label) {
	if (!Number.isFinite(value)) throw failure("ERR_INVALID_ARGUMENT", `Expected a numeric ${label}`);
	return value;
}

function createAudio(controls, files, config, notify) {
	const service = randomUUID();
	const players = new Map();
	let pending = Promise.resolve();
	let pulsing = false;
	let closed = false;
	let timer;

	function invoke(method, id, ...args) {
		return new Promise((resolve, reject) => {
			controls.audioRequest(JSON.stringify({ service, method, id, args }), (error, result) => {
				try {
					if (error) throw new Error(error);
					const reply = JSON.parse(result);
					if (reply.error) throw failure(reply.error.code, reply.error.message);
					resolve(reply.value);
				} catch (reason) {
					reject(reason);
				}
			});
		});
	}

	function sequence(operation) {
		return (...args) => {
			const next = pending.then(() => {
				if (closed) throw failure("ERR_NO_SCREEN", "The audio window closed");
				return operation(...args);
			});
			pending = next.catch(() => {});
			return next;
		};
	}

	async function source(value) {
		const address = value?.uri;
		if (typeof address !== "string") {
			throw failure("ERR_INVALID_ARGUMENT", "Expected an audio source URL");
		}
		if (/^(file|asset):/.test(address)) {
			return { uri: pathToFileURL(await files.readableFile(address)).href };
		}
		const url = new URL(address, config.server);
		if (!["https:", "http:"].includes(url.protocol)) {
			throw failure("ERR_INVALID_ARGUMENT", "Expected an HTTP URL or app-local file");
		}
		return { uri: url.href, headers: value.headers ?? undefined };
	}

	function publish(states) {
		for (const state of states) {
			const player = players.get(state.id);
			if (!player) continue;
			const last = player.last;
			if (
				!state.didJustFinish &&
				last &&
				Object.keys(state).every((key) => state[key] === last[key])
			)
				continue;
			player.last = state;
			notify(`Audio.status:${state.id}`, state);
		}
	}

	async function pulse() {
		if (pulsing || closed) return;
		const now = Date.now();
		const due = [];
		for (const [id, state] of players) {
			if (state.due > now) continue;
			state.due = now + state.interval;
			due.push(id);
		}
		if (!due.length) return;
		pulsing = true;
		try {
			await sequence(async () => publish(await invoke("poll", null, ...due)))();
		} catch (error) {
			if (!closed) console.error(error);
		} finally {
			pulsing = false;
		}
	}

	function clock() {
		if (players.size) {
			timer ??= setInterval(() => void pulse(), 50);
			timer.unref();
		} else {
			clearInterval(timer);
			timer = undefined;
		}
	}

	async function metadata(fields) {
		const artworkUrl =
			typeof fields?.artworkUrl === "string"
				? (await source({ uri: fields.artworkUrl })).uri
				: null;
		return {
			title: typeof fields?.title === "string" ? fields.title : null,
			artist: typeof fields?.artist === "string" ? fields.artist : null,
			albumTitle: typeof fields?.albumTitle === "string" ? fields.albumTitle : null,
			artworkUrl,
		};
	}

	const actions = [
		["play", (id) => invoke("play", id)],
		["pause", (id) => invoke("pause", id)],
		["seekTo", (id, seconds) => invoke("seekTo", id, number(seconds, "playback position"))],
		[
			"set",
			(id, { volume, muted, rate, loop }) =>
				invoke("set", id, {
					volume: volume === undefined ? undefined : number(volume, "volume"),
					rate: rate === undefined ? undefined : number(rate, "playback rate"),
					muted: typeof muted === "boolean" ? muted : undefined,
					loop: ["none", "single", "all"].includes(loop) ? loop : undefined,
				}),
		],
		[
			"replace",
			async (id, sources) => invoke("replace", id, await Promise.all(sources.map(source))),
		],
		[
			"add",
			async (id, item, index) =>
				invoke(
					"add",
					id,
					await source(item),
					Number.isInteger(index) ? index : Number.MAX_SAFE_INTEGER,
				),
		],
		["removeAt", (id, index) => invoke("removeAt", id, number(index, "track index"))],
		["skipTo", (id, index) => invoke("skipTo", id, number(index, "track index"))],
		["next", (id) => invoke("next", id)],
		["previous", (id) => invoke("previous", id)],
		[
			"lockScreen",
			async (id, enabled, fields, options) => {
				if (enabled && !config.backgroundPlayback) {
					throw failure(
						"ERR_BACKGROUND_PLAYBACK",
						"Enable media.backgroundPlayback for Now Playing",
					);
				}
				return invoke("lockScreen", id, enabled === true, enabled ? await metadata(fields) : {}, {
					showSeekForward: options?.showSeekForward === true,
					showSeekBackward: options?.showSeekBackward === true,
				});
			},
		],
		[
			"lockScreenMetadata",
			async (id, fields) => invoke("lockScreenMetadata", id, await metadata(fields)),
		],
	];

	const methods = new Map([["$observe", () => undefined]]);
	for (const [method, action] of actions) {
		methods.set(
			method,
			sequence(async (...args) => publish(await action(...args))),
		);
	}
	methods.set(
		"create",
		sequence(async (id, sources, options) => {
			if (!Array.isArray(sources) || typeof id !== "string" || !id || players.has(id)) {
				throw failure("ERR_INVALID_ARGUMENT", "Expected a new audio player ID and its sources");
			}
			const loop = ["none", "single", "all"].includes(options?.loop) ? options.loop : "none";
			const interval = Number.isFinite(options?.updateInterval)
				? Math.max(50, options.updateInterval)
				: 500;
			const states = await invoke("create", id, await Promise.all(sources.map(source)), { loop });
			players.set(id, { interval, due: Date.now() + interval });
			clock();
			publish(states);
		}),
	);
	methods.set(
		"remove",
		sequence(async (id) => {
			if (!players.delete(id)) return;
			clock();
			await invoke("remove", id);
		}),
	);
	methods.set(
		"setAudioMode",
		({ interruptionMode, interruptionModeAndroid, shouldPlayInBackground } = {}) => {
			if (shouldPlayInBackground && !config.backgroundPlayback) {
				throw failure("ERR_BACKGROUND_PLAYBACK", "Enable media.backgroundPlayback for Now Playing");
			}
			for (const mode of [interruptionMode, interruptionModeAndroid]) {
				if (
					mode != null &&
					!["mixWithOthers", "doNotMix", "doNotMixPersistent", "duckOthers"].includes(mode)
				) {
					throw failure("ERR_INVALID_ARGUMENT", `Unknown audio interruption mode "${mode}"`);
				}
			}
		},
	);
	methods.set(
		"setActive",
		sequence(async (enabled) => {
			await invoke("setActive", null, enabled === true);
			publish(await invoke("poll", null, ...players.keys()));
		}),
	);
	return {
		methods,
		close() {
			closed = true;
			players.clear();
			clock();
			void pending.then(() => invoke("close", null)).catch(console.error);
		},
	};
}

module.exports = { createAudio };
