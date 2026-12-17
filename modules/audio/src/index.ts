import { nativeModule } from "sveltynx/module";
import { type Backend, nextId, ownedPlayer, Player, sourceOf } from "./player.js";
import type {
	AudioMode,
	AudioPlayer,
	AudioPlayerOptions,
	AudioSource,
	AudioStatus,
} from "./types.js";

export type * from "./types.js";

const audio = nativeModule("Audio");

function nativeBackend(id: string): Backend {
	return {
		status: () => audio.call<AudioStatus>("status", id),
		watch(changed) {
			const subscription = audio.on<AudioStatus>(`status:${id}`, changed);
			return () => subscription.remove();
		},
		play: () => audio.call("play", id),
		pause: () => audio.call("pause", id),
		seekTo: (seconds) => audio.callAsync<void>("seekTo", id, seconds),
		set: (values) => audio.call("set", id, values),
		replace: (uri, headers) => audio.call("replace", id, uri, headers),
		remove: () => audio.call("remove", id),
	};
}

/** A player that lives until `remove()`, or until the page is gone. */
export function createAudioPlayer(
	source: AudioSource = null,
	options: AudioPlayerOptions = {},
): AudioPlayer {
	const id = nextId();
	const { uri, headers } = sourceOf(source);
	audio.call("create", id, uri, headers, { updateInterval: options.updateInterval ?? 500 });
	return new Player(id, nativeBackend(id));
}

/** A player that ends with the component that made it. */
export function useAudioPlayer(
	source: AudioSource = null,
	options: AudioPlayerOptions = {},
): AudioPlayer {
	return ownedPlayer(createAudioPlayer(source, options) as Player);
}

/** Says how the app's sound lives with other apps. It holds for all players. */
export async function setAudioModeAsync(mode: Partial<AudioMode>): Promise<void> {
	await audio.callAsync("setAudioMode", mode);
}

/** Lets the app's sound play, or stops all of it. On by default. */
export async function setIsAudioActiveAsync(active: boolean): Promise<void> {
	await audio.callAsync("setActive", active);
}
