/// <reference lib="dom" />
import { type Backend, nextId, ownedPlayer, Player, sourceOf } from "./player.js";
import type {
	AudioMode,
	AudioPlayer,
	AudioPlayerOptions,
	AudioSource,
	AudioStatus,
} from "./types.js";

export type * from "./types.js";

const elements = new Set<HTMLAudioElement>();
let active = true;

function webBackend(id: string, element: HTMLAudioElement): Backend {
	let finished = false;
	let error: string | null = null;
	// A loop has no "ended" event: the time goes back by itself, which a seek of ours does not count as.
	let last = 0;
	let seeking = false;
	let blob: string | undefined;
	let loads = 0;
	const free = () => {
		if (blob) URL.revokeObjectURL(blob);
		blob = undefined;
	};
	const status = (): AudioStatus => ({
		id,
		currentTime: element.currentTime,
		duration: Number.isFinite(element.duration) ? element.duration : 0,
		playing: !element.paused && !element.ended,
		isLoaded: element.readyState >= HTMLMediaElement.HAVE_METADATA,
		isBuffering: !element.paused && element.readyState < HTMLMediaElement.HAVE_FUTURE_DATA,
		didJustFinish: finished,
		loop: element.loop,
		mute: element.muted,
		volume: element.volume,
		playbackRate: element.playbackRate,
		error,
	});
	const events = [
		"play",
		"pause",
		"playing",
		"waiting",
		"timeupdate",
		"durationchange",
		"loadedmetadata",
		"ratechange",
		"volumechange",
		"seeked",
		"ended",
		"error",
		"emptied",
	];
	element.addEventListener("error", () => {
		if (element.error)
			error = element.error.message || `The sound cannot be played (${element.error.code})`;
	});
	element.addEventListener("emptied", () => {
		error = null;
	});
	// One listener for all, so that each watcher sees the same end.
	const watchers = new Set<(status: AudioStatus) => void>();
	const tell = (event: Event) => {
		const time = element.currentTime;
		finished = event.type === "ended" || (element.loop && !seeking && time + 0.2 < last);
		last = time;
		const now = status();
		finished = false;
		for (const watcher of [...watchers]) watcher(now);
	};
	for (const name of events) element.addEventListener(name, tell);
	return {
		status,
		watch(changed) {
			watchers.add(changed);
			return () => watchers.delete(changed);
		},
		play() {
			if (!active) return;
			// A browser refuses to play before the first touch. The error event tells it.
			element.play().catch((reason: Error) => {
				if (reason.name === "AbortError") return;
				error = reason.message;
				element.dispatchEvent(new Event("error"));
			});
		},
		pause: () => element.pause(),
		seekTo: (seconds) =>
			new Promise((resolve) => {
				if (element.readyState < HTMLMediaElement.HAVE_METADATA) {
					element.currentTime = seconds;
					return resolve();
				}
				seeking = true;
				element.addEventListener(
					"seeked",
					() => {
						seeking = false;
						last = element.currentTime;
						resolve();
					},
					{ once: true },
				);
				element.currentTime = seconds;
			}),
		set({ volume, muted, loop, rate }) {
			if (volume !== undefined) element.volume = volume;
			if (muted !== undefined) element.muted = muted;
			if (loop !== undefined) element.loop = loop;
			if (rate !== undefined) element.playbackRate = rate;
		},
		replace(uri, headers) {
			error = null;
			last = 0;
			free();
			const load = ++loads;
			if (!uri) {
				element.removeAttribute("src");
				element.load();
			} else if (!headers || !Object.keys(headers).length) {
				element.src = uri;
				element.load();
			} else {
				// An <audio> cannot send headers, so the file comes whole by fetch first.
				fetch(uri, { headers })
					.then((response) => {
						if (!response.ok) throw new Error(`HTTP ${response.status} for ${uri}`);
						return response.blob();
					})
					.then((data) => {
						if (load !== loads) return;
						blob = URL.createObjectURL(data);
						element.src = blob;
						element.load();
					})
					.catch((reason: Error) => {
						if (load !== loads) return;
						error = reason.message;
						element.dispatchEvent(new Event("error"));
					});
			}
		},
		remove() {
			loads++;
			free();
			element.pause();
			element.removeAttribute("src");
			element.load();
			elements.delete(element);
		},
	};
}

/** On the server, while SvelteKit renders the page, a player has nothing to play with. */
function serverBackend(id: string): Backend {
	const status: AudioStatus = {
		id,
		currentTime: 0,
		duration: 0,
		playing: false,
		isLoaded: false,
		isBuffering: false,
		didJustFinish: false,
		loop: false,
		mute: false,
		volume: 1,
		playbackRate: 1,
		error: null,
	};
	const nothing = () => {};
	return {
		status: () => status,
		watch: () => nothing,
		play: nothing,
		pause: nothing,
		seekTo: async () => {},
		set: nothing,
		replace: nothing,
		remove: nothing,
	};
}

/** A player that lives until `remove()`. */
export function createAudioPlayer(
	source: AudioSource = null,
	_options: AudioPlayerOptions = {},
): AudioPlayer {
	if (typeof Audio === "undefined") {
		const id = nextId();
		return new Player(id, serverBackend(id));
	}
	const element = new Audio();
	element.preload = "auto";
	elements.add(element);
	const id = nextId();
	const backend = webBackend(id, element);
	const { uri, headers } = sourceOf(source);
	if (uri) backend.replace(uri, headers);
	return new Player(id, backend);
}

/** A player that ends with the component that made it. */
export function useAudioPlayer(
	source: AudioSource = null,
	options: AudioPlayerOptions = {},
): AudioPlayer {
	return ownedPlayer(createAudioPlayer(source, options) as Player);
}

const MODES = ["mixWithOthers", "doNotMix", "doNotMixPersistent", "duckOthers"];

/** A browser has no such settings, so it only checks them. */
export async function setAudioModeAsync(mode: Partial<AudioMode>): Promise<void> {
	for (const value of [mode.interruptionMode, mode.interruptionModeAndroid]) {
		if (value !== undefined && !MODES.includes(value)) {
			throw new Error(`There is no interruption mode "${value}"`);
		}
	}
}

/** Stops all players, or lets them play again. */
export async function setIsAudioActiveAsync(on: boolean): Promise<void> {
	active = on;
	if (!on) for (const element of elements) element.pause();
}
