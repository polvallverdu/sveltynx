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

/** What the lock screen, the notification and the car show. */
export type AudioMetadata = {
	title?: string;
	artist?: string;
	albumTitle?: string;
	artworkUrl?: string;
};

/** The buttons of the lock screen besides play and pause. A list also has next and previous. */
export type AudioLockScreenOptions = {
	showSeekForward?: boolean;
	showSeekBackward?: boolean;
};

/** What players and lists have alike. */
interface Playing {
	readonly id: string;
	readonly playing: boolean;
	/** Seconds. */
	readonly currentTime: number;
	/** Seconds. 0 until it is known. */
	readonly duration: number;
	readonly isLoaded: boolean;
	readonly isBuffering: boolean;
	volume: number;
	muted: boolean;
	readonly playbackRate: number;

	play(): void;
	pause(): void;
	/** Resolves when the player is at the new place. */
	seekTo(seconds: number): Promise<void>;
	/** From 0.1 to 2. The pitch stays. */
	setPlaybackRate(rate: number): void;
	/**
	 * Shows the player on the lock screen and in the notifications, with its buttons. One player at
	 * a time. It needs `media: { backgroundPlayback: true }` in `sveltynx.config.js`.
	 */
	setActiveForLockScreen(
		active: boolean,
		metadata?: AudioMetadata,
		options?: AudioLockScreenOptions,
	): void;
	updateLockScreenMetadata(metadata: AudioMetadata): void;
	clearLockScreenControls(): void;
}

export type AudioPlaylistLoopMode = "none" | "single" | "all";

export interface AudioPlaylistOptions {
	sources?: AudioSource[];
	/** How often, in milliseconds, `currentTime` changes while somebody reads it. 500 by default. */
	updateInterval?: number;
	loop?: AudioPlaylistLoopMode;
}

export interface AudioPlaylistStatus {
	id: string;
	currentIndex: number;
	trackCount: number;
	currentTime: number;
	duration: number;
	playing: boolean;
	isBuffering: boolean;
	isLoaded: boolean;
	playbackRate: number;
	muted: boolean;
	volume: number;
	loop: AudioPlaylistLoopMode;
	didJustFinish: boolean;
	error: string | null;
}

export interface AudioPlaylistEvents {
	playlistStatusUpdate: AudioPlaylistStatus;
	trackChanged: { previousIndex: number; currentIndex: number };
}

/** Sounds one after another, with one player. Its properties are reactive too. */
export interface AudioPlaylist extends Playing {
	/** -1 while the list is empty. */
	readonly currentIndex: number;
	readonly trackCount: number;
	readonly currentStatus: AudioPlaylistStatus;
	loop: AudioPlaylistLoopMode;
	next(): void;
	previous(): void;
	skipTo(index: number): void;
	add(source: AudioSource): void;
	insert(source: AudioSource, index: number): void;
	/** Takes out the sound at `index`. */
	remove(index: number): void;
	/** Takes out all sounds. */
	clear(): void;
	/** Stops it and frees what it holds. It cannot be used again. */
	destroy(): void;
	addListener<Event extends keyof AudioPlaylistEvents>(
		event: Event,
		listener: (data: AudioPlaylistEvents[Event]) => void,
	): { remove(): void };
}

/**
 * One sound. Its properties are reactive: a component that reads `player.playing` shows the new
 * value when it changes. Nobody reading means nothing crosses from the phone.
 */
export interface AudioPlayer extends Playing {
	readonly paused: boolean;
	readonly currentStatus: AudioStatus;
	loop: boolean;
	replace(source: AudioSource): void;
	/** Stops it and frees what it holds. It cannot be used again. */
	remove(): void;
	addListener<Event extends keyof AudioEvents>(
		event: Event,
		listener: (data: AudioEvents[Event]) => void,
	): { remove(): void };
}

/** How the app's sound lives with the phone and with other apps. */
export interface AudioMode {
	/** iOS: play when the switch on the side is on silent. */
	playsInSilentMode: boolean;
	interruptionMode: InterruptionMode;
	interruptionModeAndroid?: InterruptionMode;
	/** iOS: lets the microphone record while sound plays. */
	allowsRecording: boolean;
	/**
	 * Plays on with the screen locked or in another app. It needs `media: { backgroundPlayback: true }`
	 * in `sveltynx.config.js`. Use the lock screen too, or Android may stop the app.
	 */
	shouldPlayInBackground: boolean;
	/** Android: plays through the earpiece, as in a call. */
	shouldRouteThroughEarpiece: boolean;
}
/**
 * `doNotMix` stops other apps' sound, and ours stops when another app plays. `mixWithOthers` plays
 * along with them. `duckOthers` makes them quieter while ours plays.
 */
export type InterruptionMode = "mixWithOthers" | "doNotMix" | "doNotMixPersistent" | "duckOthers";
