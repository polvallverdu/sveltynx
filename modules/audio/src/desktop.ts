import { reportError } from "sveltynx/internal/shell";
import { NativeError, type NativeValue, nativeModule } from "sveltynx/module";
import type { Backend, NativeStatus, Source } from "./player.js";
import type { AudioPlaylistOptions } from "./types.js";

const audio = nativeModule("Audio");
let lastId = 0;
let active: { id: string; backend: Backend } | null = null;
let selection = 0;

export function desktopActivePlayer() {
	return active;
}

export function desktopPlayer(sources: Source[], options: AudioPlaylistOptions) {
	const id = String(++lastId);
	let status: NativeStatus = {
		id,
		currentIndex: sources.length ? 0 : -1,
		trackCount: sources.length,
		currentTime: 0,
		duration: 0,
		playing: false,
		isLoaded: false,
		isBuffering: false,
		playbackRate: 1,
		muted: false,
		volume: 1,
		loop: options.loop ?? "none",
		didJustFinish: false,
		error: null,
	};
	const listeners = new Set<(state: NativeStatus) => void>();
	function update(next: NativeStatus) {
		status = next;
		for (const listener of listeners) listener(next);
	}
	const subscription = audio.on<NativeStatus>(`status:${id}`, update);
	let ended = false;
	const ready = audio.callAsync("create", id, sources, {
		loop: status.loop,
		updateInterval: options.updateInterval ?? 500,
	});
	void ready.catch((error) => {
		if (!ended)
			update({ ...status, error: error instanceof Error ? error.message : String(error) });
	});
	const call = (method: string, ...args: NativeValue[]) =>
		ready.then(() => audio.callAsync<void>(method, id, ...args));
	const send = (method: string, ...args: NativeValue[]) => {
		void call(method, ...args).catch((error) => {
			if (!ended)
				update({ ...status, error: error instanceof Error ? error.message : String(error) });
		});
	};
	const backend: Backend = {
		status: () => status,
		watch(changed) {
			listeners.add(changed);
			return () => listeners.delete(changed);
		},
		play: () => send("play"),
		pause: () => send("pause"),
		seekTo: (seconds) => call("seekTo", seconds),
		set(values) {
			status = {
				...status,
				loop: values.loop ?? status.loop,
				volume: values.volume ?? status.volume,
				muted: values.muted ?? status.muted,
				playbackRate: values.rate ?? status.playbackRate,
			};
			send("set", values);
		},
		replace: (list) => send("replace", list),
		add: (source, index) => send("add", source, index),
		removeAt: (index) => send("removeAt", index),
		skipTo: (index) => send("skipTo", index),
		next: () => send("next"),
		previous: () => send("previous"),
		lockScreen(enabled, metadata = {}, options = {}) {
			if (enabled && !audio.call<boolean>("backgroundPlayback")) {
				throw new NativeError(
					"ERR_BACKGROUND_PLAYBACK",
					"Enable media.backgroundPlayback for Now Playing",
				);
			}
			if (!enabled && active?.id !== id) return;
			const previous = active;
			const request = ++selection;
			active = enabled ? { id, backend } : null;
			void call("lockScreen", enabled, metadata, options).catch((error) => {
				if (selection === request) active = previous;
				reportError(error);
			});
		},
		lockScreenMetadata: (metadata) => send("lockScreenMetadata", metadata),
		remove() {
			if (ended) return;
			if (active?.id === id) {
				selection++;
				active = null;
			}
			ended = true;
			subscription.remove();
			listeners.clear();
			void ready
				.then(
					() => audio.callAsync("remove", id),
					() => undefined,
				)
				.catch(reportError);
		},
	};
	return { id, backend };
}
