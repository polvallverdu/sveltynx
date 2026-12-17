import type { Component } from "svelte";

/** Protected film: Widevine on Android and in Chrome, FairPlay on iOS and in Safari. */
export interface DRMOptions {
	type: "widevine" | "fairplay" | "playready" | "clearkey";
	licenseServer: string;
	headers?: Record<string, string>;
	/** FairPlay: where the certificate is. */
	certificateUrl?: string;
	/** FairPlay: the id of the content, if not in the stream. */
	contentId?: string;
	/** Android: plays on when the licence ends, while it plays. */
	multiKey?: boolean;
}

export type ContentType = "auto" | "progressive" | "hls" | "dash" | "smoothStreaming";

export interface VideoMetadata {
	title?: string;
	artist?: string;
	artwork?: string;
}

/** An address of a film, or a stream. `null` is nothing. */
export type VideoSource =
	| string
	| {
			uri: string;
			headers?: Record<string, string>;
			/** What the stream is, if its address does not say. */
			contentType?: ContentType;
			drm?: DRMOptions;
			metadata?: VideoMetadata;
			/** Keeps what was played on the phone, to play it again without network. */
			useCaching?: boolean;
			/** Files of subtitles that are not in the film, which `availableSubtitleTracks` lists too. */
			subtitles?: SubtitleSource[];
	  }
	| null;

/** A file of subtitles: WebVTT, or SubRip on Android. */
export interface SubtitleSource {
	uri: string;
	/** Such as `"en"`. */
	language: string;
	label?: string;
}

export type VideoPlayerStatus = "idle" | "loading" | "readyToPlay" | "error";

export interface SubtitleTrack {
	id: string;
	language: string | null;
	label: string | null;
}

export interface AudioTrack {
	id: string;
	language: string | null;
	label: string | null;
}

/** In pixels. */
export interface VideoSize {
	width: number;
	height: number;
}

/** One of the qualities a film comes in. */
export interface VideoTrack {
	id: string;
	/** The address of this quality in an HLS stream. Null on iOS before 26. */
	url: string | null;
	size: VideoSize;
	mimeType: string | null;
	/** Whether the phone can play it. Only Android knows; elsewhere it is true. */
	isSupported: boolean;
	/** In bits per second. */
	averageBitrate: number | null;
	peakBitrate: number | null;
	/** @deprecated Use `peakBitrate` or `averageBitrate`. */
	bitrate: number | null;
	/** In pictures per second. */
	frameRate: number | null;
	videoRange: "sdr" | "hlg" | "pq";
}

export interface PlayerError {
	message: string;
}

/** What `addListener` tells, by event. The names are expo-video's. */
export interface VideoPlayerEvents {
	playingChange: { isPlaying: boolean; oldIsPlaying?: boolean };
	statusChange: { status: VideoPlayerStatus; oldStatus?: VideoPlayerStatus; error?: PlayerError };
	timeUpdate: {
		currentTime: number;
		bufferedPosition: number;
		currentLiveTimestamp: number | null;
		currentOffsetFromLive: number | null;
	};
	playToEnd: undefined;
	sourceChange: { source: VideoSource; oldSource?: VideoSource };
	sourceLoad: {
		videoSource: VideoSource;
		duration: number;
		availableVideoTracks: VideoTrack[];
		availableSubtitleTracks: SubtitleTrack[];
		availableAudioTracks: AudioTrack[];
	};
	volumeChange: { volume: number; oldVolume?: number };
	mutedChange: { muted: boolean; oldMuted?: boolean };
	playbackRateChange: { playbackRate: number; oldPlaybackRate?: number };
	availableSubtitleTracksChange: {
		availableSubtitleTracks: SubtitleTrack[];
		oldAvailableSubtitleTracks?: SubtitleTrack[];
	};
	subtitleTrackChange: {
		subtitleTrack: SubtitleTrack | null;
		oldSubtitleTrack?: SubtitleTrack | null;
	};
	/** The quality that plays changed, chosen or by the speed of the network. */
	videoTrackChange: { videoTrack: VideoTrack | null; oldVideoTrack?: VideoTrack | null };
}

/**
 * A film that plays, shown by a `<VideoView>`. Its values are reactive: a component that reads
 * `player.playing` updates when it changes.
 */
export interface VideoPlayer {
	readonly playing: boolean;
	readonly status: VideoPlayerStatus;
	/** Why it failed, when `status` is `"error"`. */
	readonly error: PlayerError | null;
	/** In seconds. Setting it seeks. */
	currentTime: number;
	readonly duration: number;
	/** How far it has loaded, in seconds. */
	readonly bufferedPosition: number;
	readonly isLive: boolean;
	loop: boolean;
	muted: boolean;
	/** From 0 to 1. */
	volume: number;
	playbackRate: number;
	preservesPitch: boolean;
	/** Plays on when the app leaves the screen. Otherwise it pauses. */
	staysActiveInBackground: boolean;
	/** How often `timeUpdate` comes, in seconds. 0, the default, is never. */
	timeUpdateEventInterval: number;
	readonly availableSubtitleTracks: SubtitleTrack[];
	/** The subtitles shown, or `null` for none. */
	subtitleTrack: SubtitleTrack | null;
	readonly availableAudioTracks: AudioTrack[];
	audioTrack: AudioTrack | null;
	/** The qualities of the film. On the web only those of an HLS stream. */
	readonly availableVideoTracks: VideoTrack[];
	/** The quality that plays now. To choose one, set `preferredVideoTrack`. */
	readonly videoTrack: VideoTrack | null;
	/**
	 * The quality to play, or `null`, the default, for the best that the network allows. Another film
	 * starts with `null`. iOS takes it as the most it plays, and can go lower.
	 */
	preferredVideoTrack: VideoTrack | null;
	/** The largest picture to choose by itself, or `null` for no limit. It stays for the next film. */
	maxResolution: VideoSize | null;
	play(): void;
	pause(): void;
	/** Another film in its place. */
	replace(source: VideoSource): void;
	replaceAsync(source: VideoSource): Promise<void>;
	/** Moves by so many seconds, back if fewer than 0. */
	seekBy(seconds: number): void;
	/** From the start. */
	replay(): void;
	addListener<Event extends keyof VideoPlayerEvents>(
		event: Event,
		listener: (data: VideoPlayerEvents[Event]) => void,
	): { remove(): void };
	/** Ends it now. It cannot play after. */
	release(): void;
}

export interface VideoViewProps {
	player: VideoPlayer | null;
	/** The phone's own buttons to play, pause and seek. */
	nativeControls?: boolean;
	contentFit?: "contain" | "cover" | "fill";
	/**
	 * Android: `"textureView"`, the default, is drawn as a part of the page, so it clips, moves and
	 * fades with it. `"surfaceView"` is a layer of its own: better for battery, HDR and protected
	 * film, but it can spill out of rounded corners.
	 */
	surfaceType?: "textureView" | "surfaceView";
	/** iOS and the web: the button for picture in picture. Android has none. */
	allowsPictureInPicture?: boolean;
	/** Picture in picture starts when the user leaves the app while it plays. Android 12 and iOS. */
	startsPictureInPictureAutomatically?: boolean;
	onfirstframerender?: () => void;
	onfullscreenenter?: () => void;
	onfullscreenexit?: () => void;
	onpictureinpicturestart?: () => void;
	onpictureinpicturestop?: () => void;
	class?: string;
	style?: string;
}

/** What `bind:this` gives of a `<VideoView>`. The film plays on as it moves. */
export interface VideoViewMethods {
	enterFullscreen(): Promise<void>;
	exitFullscreen(): Promise<void>;
	/** Fails with `ERR_PIP_UNSUPPORTED` where the phone has none. */
	startPictureInPicture(): Promise<void>;
	stopPictureInPicture(): Promise<void>;
}

export type VideoViewComponent = Component<VideoViewProps, VideoViewMethods>;

/** A player that a row holds while it is in sight. `player` is null once another row took it. */
export interface VideoClaim {
	readonly player: VideoPlayer | null;
	/** Gives the player back to the pool, paused. */
	release(): void;
}

/** A few players that the rows of a list share. See `createVideoPool`. */
export interface VideoPool {
	readonly size: number;
	/** How many players it has made, never more than `size`. */
	readonly playerCount: number;
	/** A player for this film, taken from the row that has had one longest if none is free. */
	claim(source: VideoSource): VideoClaim;
	/** Ends all its players. */
	release(): void;
}
