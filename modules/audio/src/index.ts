import { device } from "sveltynx/device";
import { nativeModule, type PermissionResponse } from "sveltynx/module";
import { desktopActivePlayer, desktopPlayer, desktopRecorder } from "./desktop.js";
import { type Backend, type NativeStatus, owned, Player, Playlist, sourcesOf } from "./player.js";
import { Recorder, type RecorderBackend } from "./recorder.js";
import { optionsFor } from "./recording.js";
import type {
	AudioMode,
	AudioPlayer,
	AudioPlayerOptions,
	AudioPlaylist,
	AudioPlaylistOptions,
	AudioRecorder,
	AudioSource,
	RecorderState,
	RecordingOptions,
	RecordingStatus,
} from "./types.js";

export { type PermissionResponse, PermissionStatus } from "sveltynx/module";
export { AudioQuality, IOSOutputFormat, RecordingPresets } from "./recording.js";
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
	if (device.platform === "desktop") {
		const { id, backend } = desktopPlayer(sourcesOf([source]), options);
		return new Player(id, backend);
	}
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
	if (device.platform === "desktop") {
		const { id, backend } = desktopPlayer(sourcesOf(options.sources ?? []), options);
		return new Playlist(id, backend);
	}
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
	if (device.platform === "desktop") {
		const current = desktopActivePlayer();
		return current ? new Player(current.id, current.backend) : null;
	}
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

const platform = (): "android" | "ios" => (device.platform === "ios" ? "ios" : "android");

function recorderBackend(id: string): RecorderBackend {
	return {
		status: () => audio.call<RecorderState>("recorderStatus", id),
		watch(changed) {
			const subscription = audio.on<RecorderState>(`recorder:${id}`, changed);
			return () => subscription.remove();
		},
		onRecording(listener) {
			const subscription = audio.on<RecordingStatus>(`recording:${id}`, listener);
			return () => subscription.remove();
		},
		prepare: (options) =>
			audio.callAsync<void>(
				"recorderPrepare",
				id,
				options ? optionsFor(options, platform()) : null,
			),
		record: (seconds) => audio.call("recorderRecord", id, seconds ?? null),
		pause: () => audio.call("recorderPause", id),
		stop: () => audio.callAsync<RecorderState>("recorderStop", id),
		release: () => audio.call("recorderRelease", id),
	};
}

/**
 * Records the microphone. It lives until `release()`, or until the page is gone. The app needs
 * `media: { recording: true }` in `sveltynx.config.js`.
 */
export function createAudioRecorder(
	options: Partial<RecordingOptions> = {},
	statusListener?: (status: RecordingStatus) => void,
): AudioRecorder {
	const desktop = device.platform === "desktop" ? desktopRecorder(options) : undefined;
	const id = desktop?.id ?? audio.call<string>("recorderCreate", optionsFor(options, platform()));
	const recorder = new Recorder(id, desktop?.backend ?? recorderBackend(id));
	if (statusListener) recorder.addListener("recordingStatusUpdate", statusListener);
	return recorder;
}

/** A recorder that ends with the component that made it. */
export function useAudioRecorder(
	options: Partial<RecordingOptions> = {},
	statusListener?: (status: RecordingStatus) => void,
): AudioRecorder {
	return owned(createAudioRecorder(options, statusListener), "useAudioRecorder", (recorder) =>
		recorder.release(),
	);
}

export const getRecordingPermissionsAsync = (): Promise<PermissionResponse> =>
	audio.callAsync("getRecordingPermissions");

export const requestRecordingPermissionsAsync = (): Promise<PermissionResponse> =>
	audio.callAsync("requestRecordingPermissions");
