/// <reference lib="dom" />
import {
	type Backend,
	type NativeStatus,
	owned,
	Player,
	Playlist,
	type Source,
	sourcesOf,
} from "./player.js";
import type {
	AudioMetadata,
	AudioMode,
	AudioPlayer,
	AudioPlayerOptions,
	AudioPlaylist,
	AudioPlaylistOptions,
	AudioSource,
} from "./types.js";

export { type PermissionResponse, PermissionStatus } from "sveltynx/module";
export { AudioQuality, IOSOutputFormat, RecordingPresets } from "./recording.js";
export type * from "./types.js";
export {
	createAudioRecorder,
	getRecordingPermissionsAsync,
	requestRecordingPermissionsAsync,
	useAudioRecorder,
} from "./web-recorder.js";

const elements = new Set<HTMLAudioElement>();
let active = true;
let count = 0;
/** The player that the browser's own controls drive, in the notification or on the keyboard. */
let shown: HTMLAudioElement | undefined;

const EVENTS = [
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

/** One `<audio>` plays a list, one source after another. */
function webBackend(id: string, element: HTMLAudioElement, first: Source[]): Backend {
	let sources: Source[] = [];
	let index = -1;
	let loop: NativeStatus["loop"] = "none";
	let finished = false;
	let error: string | null = null;
	// A loop has no "ended" event: the time goes back by itself, which a seek of ours does not count as.
	let last = 0;
	let seeking = false;
	let blob: string | undefined;
	let loads = 0;
	const watchers = new Set<(status: NativeStatus) => void>();

	const status = (): NativeStatus => ({
		id,
		currentTime: element.currentTime,
		duration: Number.isFinite(element.duration) ? element.duration : 0,
		playing: !element.paused && !element.ended,
		isLoaded: index >= 0 && element.readyState >= HTMLMediaElement.HAVE_METADATA,
		isBuffering: !element.paused && element.readyState < HTMLMediaElement.HAVE_FUTURE_DATA,
		didJustFinish: finished,
		loop,
		muted: element.muted,
		volume: element.volume,
		playbackRate: element.playbackRate,
		currentIndex: index,
		trackCount: sources.length,
		error,
	});
	const tell = () => {
		const now = status();
		finished = false;
		for (const watcher of [...watchers]) watcher(now);
	};
	const free = () => {
		if (blob) URL.revokeObjectURL(blob);
		blob = undefined;
	};

	/** Loads the source at `at`, and plays it if `play`. */
	function load(at: number, play: boolean) {
		free();
		error = null;
		last = 0;
		const current = ++loads;
		index = sources.length ? Math.min(Math.max(at, 0), sources.length - 1) : -1;
		const source = sources[index];
		const start = () => {
			if (play) backend.play();
		};
		if (!source) {
			element.removeAttribute("src");
			element.load();
		} else if (!source.headers || !Object.keys(source.headers).length) {
			element.src = source.uri;
			element.load();
			start();
		} else {
			// An <audio> cannot send headers, so the file comes whole by fetch first.
			fetch(source.uri, { headers: source.headers })
				.then((response) => {
					if (!response.ok) throw new Error(`HTTP ${response.status} for ${source.uri}`);
					return response.blob();
				})
				.then((data) => {
					if (current !== loads) return;
					blob = URL.createObjectURL(data);
					element.src = blob;
					element.load();
					start();
				})
				.catch((reason: Error) => {
					if (current !== loads) return;
					error = reason.message;
					tell();
				});
		}
		tell();
	}

	element.addEventListener("error", () => {
		if (element.error)
			error = element.error.message || `The sound cannot be played (${element.error.code})`;
	});
	// One listener for all, so that each watcher sees the same end.
	const changed = (event: Event) => {
		const time = element.currentTime;
		if (event.type === "ended") {
			finished = true;
			const next = loop === "all" ? (index + 1) % sources.length : index + 1;
			if (next < sources.length) {
				tell();
				return load(next, true);
			}
		} else if (element.loop && !seeking && time + 0.2 < last) finished = true;
		last = time;
		tell();
	};
	for (const name of EVENTS) element.addEventListener(name, changed);

	const backend: Backend = {
		status,
		watch(changed) {
			watchers.add(changed);
			return () => watchers.delete(changed);
		},
		play() {
			if (!active || index < 0) return;
			// A browser refuses to play before the first touch. The error tells it.
			element.play().catch((reason: Error) => {
				if (reason.name === "AbortError") return;
				error = reason.message;
				tell();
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
		set(values) {
			if (values.volume !== undefined) element.volume = values.volume;
			if (values.muted !== undefined) element.muted = values.muted;
			if (values.loop !== undefined) {
				loop = values.loop;
				element.loop = loop === "single";
			}
			if (values.rate !== undefined) element.playbackRate = values.rate;
		},
		replace(list) {
			sources = [...list];
			load(0, false);
		},
		add(source, at) {
			const place = at === undefined ? sources.length : Math.min(Math.max(at, 0), sources.length);
			sources.splice(place, 0, source);
			if (index < 0) load(0, false);
			else {
				if (place <= index) index++;
				tell();
			}
		},
		removeAt(at) {
			if (at < 0 || at >= sources.length) return;
			sources.splice(at, 1);
			if (at < index) {
				index--;
				tell();
			} else if (at === index) load(index, !element.paused);
			else tell();
		},
		skipTo(at) {
			if (at >= 0 && at < sources.length) load(at, !element.paused);
		},
		next() {
			const next = loop === "all" && sources.length ? (index + 1) % sources.length : index + 1;
			if (next < sources.length) load(next, !element.paused);
		},
		previous() {
			// As on the phones: back to the start first, unless it has only just started.
			if (element.currentTime > 3 || index <= 0) {
				element.currentTime = 0;
				return;
			}
			load(index - 1, !element.paused);
		},
		lockScreen(on, metadata, options) {
			if (!on) {
				if (shown === element) hideSession();
				return;
			}
			shown = element;
			showSession(backend, metadata, options?.showSeekForward, options?.showSeekBackward);
		},
		lockScreenMetadata(metadata) {
			if (shown === element) showMetadata(metadata);
		},
		remove() {
			loads++;
			free();
			if (shown === element) hideSession();
			for (const name of EVENTS) element.removeEventListener(name, changed);
			element.pause();
			element.removeAttribute("src");
			element.load();
			elements.delete(element);
		},
	};
	sources = [...first];
	if (sources.length) load(0, false);
	return backend;
}

function showMetadata({ title, artist, albumTitle, artworkUrl }: AudioMetadata = {}) {
	if (!("mediaSession" in navigator)) return;
	navigator.mediaSession.metadata = new MediaMetadata({
		title,
		artist,
		album: albumTitle,
		artwork: artworkUrl ? [{ src: artworkUrl }] : [],
	});
}

const ACTIONS: MediaSessionAction[] = [
	"play",
	"pause",
	"nexttrack",
	"previoustrack",
	"seekto",
	"seekforward",
	"seekbackward",
];

function showSession(
	backend: Backend,
	metadata?: AudioMetadata,
	forward?: boolean,
	backward?: boolean,
) {
	if (!("mediaSession" in navigator)) return;
	showMetadata(metadata);
	const by = (seconds: number) => () =>
		void backend.seekTo(Math.max(0, backend.status().currentTime + seconds));
	const handlers: Record<string, MediaSessionActionHandler | null> = {
		play: () => backend.play(),
		pause: () => backend.pause(),
		nexttrack: () => backend.next(),
		previoustrack: () => backend.previous(),
		seekto: ({ seekTime }) => void backend.seekTo(seekTime ?? 0),
		seekforward: forward ? by(10) : null,
		seekbackward: backward ? by(-10) : null,
	};
	for (const action of ACTIONS) setHandler(action, handlers[action] ?? null);
}

function hideSession() {
	shown = undefined;
	if (!("mediaSession" in navigator)) return;
	navigator.mediaSession.metadata = null;
	for (const action of ACTIONS) setHandler(action, null);
}

function setHandler(action: MediaSessionAction, handler: MediaSessionActionHandler | null) {
	try {
		navigator.mediaSession.setActionHandler(action, handler);
	} catch {
		// The browser has no such button.
	}
}

/** On the server, while SvelteKit renders the page, a player has nothing to play with. */
function serverBackend(id: string): Backend {
	const status: NativeStatus = {
		id,
		currentTime: 0,
		duration: 0,
		playing: false,
		isLoaded: false,
		isBuffering: false,
		didJustFinish: false,
		loop: "none",
		muted: false,
		volume: 1,
		playbackRate: 1,
		currentIndex: -1,
		trackCount: 0,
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
		add: nothing,
		removeAt: nothing,
		skipTo: nothing,
		next: nothing,
		previous: nothing,
		lockScreen: nothing,
		lockScreenMetadata: nothing,
		remove: nothing,
	};
}

function backendFor(sources: AudioSource[], options: AudioPlaylistOptions): [string, Backend] {
	const id = `${++count}`;
	if (typeof Audio === "undefined") return [id, serverBackend(id)];
	const element = new Audio();
	element.preload = "auto";
	elements.add(element);
	const backend = webBackend(id, element, sourcesOf(sources));
	if (options.loop) backend.set({ loop: options.loop });
	return [id, backend];
}

/** A player that lives until `remove()`. */
export function createAudioPlayer(
	source: AudioSource = null,
	_options: AudioPlayerOptions = {},
): AudioPlayer {
	return new Player(...backendFor([source], {}));
}

/** A player that ends with the component that made it. */
export function useAudioPlayer(
	source: AudioSource = null,
	options: AudioPlayerOptions = {},
): AudioPlayer {
	return owned(createAudioPlayer(source, options), "useAudioPlayer", (player) => player.remove());
}

/** Sounds one after another. It lives until `destroy()`. */
export function createAudioPlaylist(options: AudioPlaylistOptions = {}): AudioPlaylist {
	return new Playlist(...backendFor(options.sources ?? [], options));
}

/** A list that ends with the component that made it. */
export function useAudioPlaylist(options: AudioPlaylistOptions = {}): AudioPlaylist {
	return owned(createAudioPlaylist(options), "useAudioPlaylist", (list) => list.destroy());
}

/** A website's sound ends with its page, so there is none from before. */
export function getActivePlayer(): AudioPlayer | null {
	return null;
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
