/** An address, `file://` or `http(s)://`. Headers go with each request, but not on the web. */
export type AudioSource = string | null | { uri?: string; headers?: Record<string, string> };

export interface AudioPlayerOptions {
	/** How often, in milliseconds, `currentTime` changes while somebody reads it. 500 by default. */
	updateInterval?: number;
}

/** All that a player knows, at once. `playbackStatusUpdate` gives it. */
export interface AudioStatus {
	id: string;
	currentTime: number;
	duration: number;
	playing: boolean;
	isLoaded: boolean;
	isBuffering: boolean;
	/** True only in the status that tells the end. */
	didJustFinish: boolean;
	loop: boolean;
	mute: boolean;
	volume: number;
	playbackRate: number;
	error: string | null;
}

export interface AudioEvents {
	playbackStatusUpdate: AudioStatus;
}

/**
 * One sound. Its properties are reactive: a component that reads `player.playing` shows the new
 * value when it changes. Nobody reading means nothing crosses from the phone.
 */
export interface AudioPlayer {
	readonly id: string;
	readonly playing: boolean;
	readonly paused: boolean;
	/** Seconds. */
	readonly currentTime: number;
	/** Seconds. 0 until it is known. */
	readonly duration: number;
	readonly isLoaded: boolean;
	readonly isBuffering: boolean;
	readonly currentStatus: AudioStatus;
	volume: number;
	muted: boolean;
	loop: boolean;
	readonly playbackRate: number;

	play(): void;
	pause(): void;
	/** Resolves when the player is at the new place. */
	seekTo(seconds: number): Promise<void>;
	replace(source: AudioSource): void;
	/** From 0.1 to 2. The pitch stays. */
	setPlaybackRate(rate: number): void;
	addListener<Event extends keyof AudioEvents>(
		event: Event,
		listener: (data: AudioEvents[Event]) => void,
	): { remove(): void };
	/** Stops it and frees what it holds. It cannot be used again. */
	remove(): void;
}

/** How the app's sound lives with the phone and with other apps. */
export interface AudioMode {
	/** iOS: play when the switch on the side is on silent. */
	playsInSilentMode: boolean;
	interruptionMode: InterruptionMode;
	interruptionModeAndroid?: InterruptionMode;
	/** iOS: lets the microphone record while sound plays. */
	allowsRecording: boolean;
	/** Comes with the lock screen, in a later version. */
	shouldPlayInBackground: boolean;
	/** Android: plays through the earpiece, as in a call. */
	shouldRouteThroughEarpiece: boolean;
}
/**
 * `doNotMix` stops other apps' sound, and ours stops when another app plays. `mixWithOthers` plays
 * along with them. `duckOthers` makes them quieter while ours plays.
 */
export type InterruptionMode = "mixWithOthers" | "doNotMix" | "doNotMixPersistent" | "duckOthers";
