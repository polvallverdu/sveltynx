import { nativeModule } from "sveltynx/module";
import { type Backend, type NativeStatus, owned, Player, Playlist, sourcesOf } from "./player.js";
import type {
	AudioMode,
	AudioPlayer,
	AudioPlayerOptions,
	AudioPlaylist,
	AudioPlaylistOptions,
	AudioSource,
} from "./types.js";

export type * from "./types.js";

const audio = nativeModule("Audio");

function nativeBackend(id: string): Backend {
	const call = (method: string, ...args: Parameters<typeof audio.call>[1][]) =>
		audio.call(method, id, ...args);
	return {
		status: () => audio.call<NativeStatus>("status", id),
		watch(changed) {
			const subscription = audio.on<NativeStatus>(`status:${id}`, changed);
			return () => subscription.remove();
		},
		play: () => call("play"),
		pause: () => call("pause"),
		seekTo: (seconds) => audio.callAsync<void>("seekTo", id, seconds),
		set: (values) => call("set", values),
		replace: (sources) => call("replace", sources),
		add: (source, index) => call("add", source, index),
		removeAt: (index) => call("removeAt", index),
		skipTo: (index) => call("skipTo", index),
		next: () => call("next"),
		previous: () => call("previous"),
		lockScreen: (active, metadata = {}, options = {}) =>
			call("lockScreen", active, metadata, options),
		lockScreenMetadata: (metadata) => call("lockScreenMetadata", metadata),
		remove: () => call("remove"),
	};
}

const create = (sources: AudioSource[], options: AudioPlaylistOptions) =>
	audio.call<string>("create", sourcesOf(sources), {
		updateInterval: options.updateInterval ?? 500,
		loop: options.loop ?? "none",
	});

/** A player that lives until `remove()`, or until the page is gone. */
export function createAudioPlayer(
	source: AudioSource = null,
	options: AudioPlayerOptions = {},
): AudioPlayer {
	const id = create([source], options);
	return new Player(id, nativeBackend(id));
}

/** A player that ends with the component that made it. */
export function useAudioPlayer(
	source: AudioSource = null,
	options: AudioPlayerOptions = {},
): AudioPlayer {
	return owned(createAudioPlayer(source, options), "useAudioPlayer", (player) => player.remove());
}

/** Sounds one after another. It lives until `destroy()`, or until the page is gone. */
export function createAudioPlaylist(options: AudioPlaylistOptions = {}): AudioPlaylist {
	const id = create(options.sources ?? [], options);
	return new Playlist(id, nativeBackend(id));
}

/** A list that ends with the component that made it. */
export function useAudioPlaylist(options: AudioPlaylistOptions = {}): AudioPlaylist {
	return owned(createAudioPlaylist(options), "useAudioPlaylist", (list) => list.destroy());
}

/**
 * The player on the lock screen. It plays on in the background after its page is gone, and the next
 * page takes it back with this, to show its controls. Expo has no such function.
 */
export function getActivePlayer(): AudioPlayer | null {
	const id = audio.call<string | null>("active");
	return id ? new Player(id, nativeBackend(id)) : null;
}

/** Says how the app's sound lives with other apps. It holds for all players. */
export async function setAudioModeAsync(mode: Partial<AudioMode>): Promise<void> {
	await audio.callAsync("setAudioMode", mode);
}

/** Lets the app's sound play, or stops all of it. On by default. */
export async function setIsAudioActiveAsync(active: boolean): Promise<void> {
	await audio.callAsync("setActive", active);
}
