import { onDestroy } from "svelte";
import { createSubscriber } from "svelte/reactivity";
import { makePool } from "./pool.js";
import type {
	AudioTrack,
	DRMOptions,
	SubtitleTrack,
	VideoPlayer,
	VideoPlayerEvents,
	VideoPlayerStatus,
	VideoPool,
	VideoSize,
	VideoSource,
	VideoTrack,
	VideoViewComponent,
} from "./types.js";
import View from "./web/VideoView.svelte";

export type * from "./types.js";

/** The events of the element after which a value may have changed. */
const CHANGES = [
	"play",
	"pause",
	"playing",
	"waiting",
	"seeking",
	"seeked",
	"timeupdate",
	"durationchange",
	"volumechange",
	"ratechange",
	"loadstart",
	"loadedmetadata",
	"canplay",
	"progress",
	"ended",
	"error",
	"emptied",
	"qualitychange",
];

/** The names that browsers give the kinds of DRM. */
const KEY_SYSTEMS = {
	widevine: "com.widevine.alpha",
	fairplay: "com.apple.fps",
	playready: "com.microsoft.playready",
	clearkey: "org.w3.clearkey",
} as const;

const isHls = (source: { uri: string; contentType?: string }) =>
	source.contentType === "hls" ||
	(source.contentType !== "progressive" && /\.m3u8($|\?)/i.test(source.uri));

/** The engine of Video.js for HLS, which drives hls.js. */
type HlsAdapter = InstanceType<typeof import("@videojs/hlsjs-video").HlsJsAdapter>;
/** Its type names the usual heights only, but it takes any. */
type Limit = NonNullable<NonNullable<HlsAdapter["source"]>["maxAutoResolution"]>;

/**
 * What the engine knows and a browser's element does not. The controls of Video.js look for these on
 * the element: the qualities and the sound tracks for their menus, and the error for its message.
 */
const ENGINE_VALUES = [
	"videoRenditions",
	"audioTracks",
	"error",
	"streamType",
	"liveEdgeStart",
	"targetLiveWindow",
] as const;

/** The names of codecs as Android and iOS tell them, by the start of their name in a stream. */
const CODECS: Record<string, string> = {
	avc1: "video/avc",
	avc3: "video/avc",
	hvc1: "video/hevc",
	hev1: "video/hevc",
	dvh1: "video/dolby-vision",
	dvhe: "video/dolby-vision",
	av01: "video/av01",
	vp09: "video/x-vnd.on2.vp9",
};

/** The events of the engine's list of qualities, which become our "qualitychange" on the element. */
const QUALITY_EVENTS = ["addrendition", "removerendition", "change", "activechange"] as const;

/**
 * A limit as the engine takes it: the height of a 16:9 picture with as many pixels. Rounded up, so a
 * quality of exactly this size is within it.
 */
export function limitOf(size: VideoSize | null): Limit | undefined {
	if (!size || !(size.width > 0 && size.height > 0)) return undefined;
	return `${Math.ceil(Math.sqrt((size.width * size.height * 9) / 16))}p` as Limit;
}

const trackOf = (
	track: { id: string; language?: string | null; label?: string | null },
	index: number,
) => ({
	id: track.id || String(index),
	language: track.language || null,
	label: track.label || null,
});

/** A player of the browser: a `<video>` element that `<VideoView>` puts on the page. */
class WebVideoPlayer implements VideoPlayer {
	/** Undefined while the page is made on the server. */
	readonly video: HTMLVideoElement | undefined;
	#hls: HlsAdapter | undefined;
	#source: Exclude<VideoSource, string> = null;
	#waiting = false;
	#tellsError = false;
	#released = false;
	#interval = 0;
	#maxResolution: VideoSize | null = null;
	#timer: ReturnType<typeof setInterval> | undefined;
	#listeners = new Map<string, Set<(data: never) => void>>();
	#subscribe = createSubscriber((changed) => {
		const video = this.video;
		if (!video) return;
		for (const event of CHANGES) video.addEventListener(event, changed);
		video.textTracks.addEventListener("change", changed);
		video.textTracks.addEventListener("addtrack", changed);
		return () => {
			for (const event of CHANGES) video.removeEventListener(event, changed);
			video.textTracks.removeEventListener("change", changed);
			video.textTracks.removeEventListener("addtrack", changed);
		};
	});
	staysActiveInBackground = true;

	constructor(source: VideoSource) {
		if (typeof document === "undefined") return;
		const video = document.createElement("video");
		video.playsInline = true;
		video.preload = "auto";
		video.crossOrigin = "anonymous";
		video.style.width = "100%";
		video.style.height = "100%";
		video.style.display = "block";
		this.video = video;
		for (const name of ENGINE_VALUES) {
			Object.defineProperty(video, name, {
				configurable: true,
				get: () => this.#hls?.[name] ?? Reflect.get(HTMLVideoElement.prototype, name, video),
			});
		}
		this.#watch(video);
		this.replace(source);
	}

	#emit<Event extends keyof VideoPlayerEvents>(
		event: Event,
		data?: VideoPlayerEvents[Event],
	): void {
		for (const listener of this.#listeners.get(event) ?? []) {
			(listener as (data: VideoPlayerEvents[Event] | undefined) => void)(data);
		}
	}

	/** Tells `addListener` what the element tells. */
	#watch(video: HTMLVideoElement): void {
		let status = this.status;
		let playing = false;
		let volume = 1;
		let muted = false;
		let rate = 1;
		const statusChanged = () => {
			if (this.status === status) return;
			const oldStatus = status;
			status = this.status;
			this.#emit("statusChange", {
				status,
				oldStatus,
				...(this.error ? { error: this.error } : {}),
			});
		};
		// By the event, not by the element: a pause right after play() comes before the "play" event.
		const playingChanged = (isPlaying: boolean) => {
			if (isPlaying === playing) return;
			playing = isPlaying;
			this.#emit("playingChange", { isPlaying, oldIsPlaying: !isPlaying });
		};
		video.addEventListener("waiting", () => {
			this.#waiting = true;
			statusChanged();
		});
		for (const event of ["playing", "canplay", "seeked"]) {
			video.addEventListener(event, () => {
				this.#waiting = false;
				statusChanged();
			});
		}
		for (const event of ["loadstart", "error", "emptied"])
			video.addEventListener(event, statusChanged);
		video.addEventListener("play", () => playingChanged(true));
		for (const event of ["pause", "ended", "emptied"]) {
			video.addEventListener(event, () => playingChanged(false));
		}
		video.addEventListener("ended", () => this.#emit("playToEnd"));
		video.addEventListener("loadedmetadata", () => {
			this.#emit("sourceLoad", {
				videoSource: this.#source,
				duration: this.duration,
				availableVideoTracks: this.availableVideoTracks,
				availableSubtitleTracks: this.availableSubtitleTracks,
				availableAudioTracks: this.availableAudioTracks,
			});
		});
		video.addEventListener("volumechange", () => {
			if (video.volume !== volume) {
				this.#emit("volumeChange", { volume: video.volume, oldVolume: volume });
				volume = video.volume;
			}
			if (video.muted !== muted) {
				this.#emit("mutedChange", { muted: video.muted, oldMuted: muted });
				muted = video.muted;
			}
		});
		video.addEventListener("ratechange", () => {
			if (video.playbackRate === rate) return;
			this.#emit("playbackRateChange", { playbackRate: video.playbackRate, oldPlaybackRate: rate });
			rate = video.playbackRate;
		});
		let subtitles = "";
		let subtitle: SubtitleTrack | null = null;
		const tracksChanged = () => {
			const available = this.availableSubtitleTracks;
			if (JSON.stringify(available) !== subtitles) {
				this.#emit("availableSubtitleTracksChange", { availableSubtitleTracks: available });
				subtitles = JSON.stringify(available);
			}
			const shown = this.subtitleTrack;
			if (shown?.id !== subtitle?.id) {
				this.#emit("subtitleTrackChange", { subtitleTrack: shown, oldSubtitleTrack: subtitle });
				subtitle = shown;
			}
		};
		video.textTracks.addEventListener("addtrack", tracksChanged);
		video.textTracks.addEventListener("change", tracksChanged);
		let quality: VideoTrack | null = null;
		const qualityChanged = () => {
			const playing = this.videoTrack;
			if (playing?.url === quality?.url) return;
			const oldVideoTrack = quality;
			quality = playing;
			this.#emit("videoTrackChange", { videoTrack: playing, oldVideoTrack });
		};
		video.addEventListener("qualitychange", qualityChanged);
		video.addEventListener("emptied", qualityChanged);
		document.addEventListener("visibilitychange", () => {
			if (document.visibilityState === "hidden" && !this.staysActiveInBackground) video.pause();
		});
	}

	#read(): HTMLVideoElement | undefined {
		this.#subscribe();
		return this.video;
	}

	get playing() {
		const video = this.#read();
		return !!video && !video.paused && !video.ended;
	}
	get status(): VideoPlayerStatus {
		const video = this.#read();
		if (!video || !this.#source) return "idle";
		if (video.error) return "error";
		if (this.#waiting || video.readyState < HTMLMediaElement.HAVE_FUTURE_DATA) return "loading";
		return "readyToPlay";
	}
	get error() {
		const error = this.#read()?.error;
		return error
			? { message: error.message || `The browser failed with code ${error.code}` }
			: null;
	}
	get currentTime() {
		return this.#read()?.currentTime ?? 0;
	}
	set currentTime(seconds: number) {
		if (this.video) this.video.currentTime = Math.max(0, seconds);
	}
	get duration() {
		const duration = this.#read()?.duration ?? 0;
		return Number.isFinite(duration) ? duration : 0;
	}
	get bufferedPosition() {
		const video = this.#read();
		if (!video) return 0;
		const { buffered, currentTime } = video;
		for (let i = 0; i < buffered.length; i++) {
			if (buffered.start(i) <= currentTime && currentTime <= buffered.end(i))
				return buffered.end(i);
		}
		return 0;
	}
	get isLive() {
		return this.#read()?.duration === Number.POSITIVE_INFINITY;
	}
	get loop() {
		return this.#read()?.loop ?? false;
	}
	set loop(loop: boolean) {
		if (this.video) this.video.loop = loop;
	}
	get muted() {
		return this.#read()?.muted ?? false;
	}
	set muted(muted: boolean) {
		if (this.video) this.video.muted = muted;
	}
	get volume() {
		return this.#read()?.volume ?? 1;
	}
	set volume(volume: number) {
		if (this.video) this.video.volume = Math.min(1, Math.max(0, volume));
	}
	get playbackRate() {
		return this.#read()?.playbackRate ?? 1;
	}
	set playbackRate(rate: number) {
		if (this.video) this.video.playbackRate = Math.min(16, Math.max(0.1, rate));
	}
	get preservesPitch() {
		return this.video?.preservesPitch ?? true;
	}
	set preservesPitch(preserves: boolean) {
		if (this.video) this.video.preservesPitch = preserves;
	}
	get timeUpdateEventInterval() {
		return this.#interval;
	}
	set timeUpdateEventInterval(seconds: number) {
		this.#interval = Math.max(0, seconds);
		clearInterval(this.#timer);
		this.#timer = undefined;
		if (!this.#interval) return;
		this.#timer = setInterval(() => {
			if (!this.playing) return;
			this.#emit("timeUpdate", {
				currentTime: this.currentTime,
				bufferedPosition: this.bufferedPosition,
				currentLiveTimestamp: null,
				currentOffsetFromLive: null,
			});
		}, this.#interval * 1000);
	}

	#subtitles(): TextTrack[] {
		const tracks = this.#read()?.textTracks;
		if (!tracks) return [];
		return [...tracks].filter((track) => track.kind === "subtitles" || track.kind === "captions");
	}
	get availableSubtitleTracks(): SubtitleTrack[] {
		return this.#subtitles().map(trackOf);
	}
	get subtitleTrack(): SubtitleTrack | null {
		const tracks = this.#subtitles();
		const index = tracks.findIndex((track) => track.mode === "showing");
		const track = tracks[index];
		return track ? trackOf(track, index) : null;
	}
	set subtitleTrack(wanted: SubtitleTrack | null) {
		this.#subtitles().forEach((track, index) => {
			track.mode = wanted && trackOf(track, index).id === wanted.id ? "showing" : "disabled";
		});
	}
	get availableAudioTracks(): AudioTrack[] {
		// Safari lists them for every film, and the engine for HLS.
		const tracks = (this.#read() as { audioTracks?: ArrayLike<AudioTrack> } | undefined)
			?.audioTracks;
		return tracks ? Array.from(tracks, trackOf) : [];
	}
	get audioTrack(): AudioTrack | null {
		const tracks = (
			this.#read() as { audioTracks?: ArrayLike<AudioTrack & { enabled: boolean }> } | undefined
		)?.audioTracks;
		if (!tracks) return null;
		const index = Array.from(tracks).findIndex((track) => track.enabled);
		const track = tracks[index];
		return track ? trackOf(track, index) : null;
	}
	set audioTrack(wanted: AudioTrack | null) {
		const tracks = (
			this.video as { audioTracks?: ArrayLike<AudioTrack & { enabled: boolean }> } | undefined
		)?.audioTracks;
		if (!tracks || !wanted) return;
		Array.from(tracks).forEach((track, index) => {
			track.enabled = trackOf(track, index).id === wanted.id;
		});
	}

	get availableVideoTracks(): VideoTrack[] {
		this.#read();
		return (this.#hls?.engine?.levels ?? []).map((level, index) => ({
			id: String(index),
			url: level.url[0] ?? null,
			size: { width: level.width, height: level.height },
			mimeType: CODECS[level.videoCodec?.slice(0, 4) ?? ""] ?? null,
			isSupported: true,
			averageBitrate: level.averageBitrate || null,
			peakBitrate: level.maxBitrate || null,
			bitrate: level.maxBitrate || level.averageBitrate || null,
			frameRate: level.frameRate || null,
			videoRange: level.videoRange === "PQ" ? "pq" : level.videoRange === "HLG" ? "hlg" : "sdr",
		}));
	}
	#quality(is: "active" | "selected"): VideoTrack | null {
		const tracks = this.availableVideoTracks;
		const rendition = [...(this.#hls?.videoRenditions ?? [])].find((rendition) => rendition[is]);
		return tracks.find((track) => track.id === rendition?.id) ?? null;
	}
	get videoTrack() {
		return this.#quality("active");
	}
	get preferredVideoTrack() {
		return this.#quality("selected");
	}
	set preferredVideoTrack(wanted: VideoTrack | null) {
		const list = this.#hls?.videoRenditions;
		if (list) list.selectedIndex = [...list].findIndex(({ id }) => id === wanted?.id);
	}
	get maxResolution() {
		return this.#maxResolution;
	}
	set maxResolution(size: VideoSize | null) {
		this.#maxResolution = limitOf(size) ? size : null;
		const hls = this.#hls;
		if (!hls?.source) return;
		const { maxAutoResolution: _, ...source } = hls.source;
		hls.source = { ...source, ...this.#limit() };
	}
	#limit() {
		const maxAutoResolution = limitOf(this.#maxResolution);
		return maxAutoResolution ? { maxAutoResolution } : {};
	}

	#alive(): HTMLVideoElement | undefined {
		if (this.#released) throw new Error("This video player was released");
		return this.video;
	}

	play(): void {
		this.#alive()
			?.play()
			.catch((error: Error) => {
				// The browser plays sound only after the user did something.
				if (error.name === "NotAllowedError")
					console.warn("The browser does not let the video play yet:", error.message);
			});
	}
	pause(): void {
		this.#alive()?.pause();
	}
	replace(source: VideoSource): void {
		const video = this.#alive();
		const old = this.#source;
		const next =
			typeof source === "string" ? (source ? { uri: source } : null) : source?.uri ? source : null;
		this.#source = next;
		this.#hls?.destroy();
		this.#hls = undefined;
		this.#waiting = false;
		if (video) {
			if (!next) {
				video.removeAttribute("src");
				video.load();
			} else if (isHls(next)) {
				video.removeAttribute("src");
				void this.#playHls(video, next);
			} else {
				video.src = next.uri;
			}
			for (const track of [...video.querySelectorAll("track")]) track.remove();
			for (const subtitles of next?.subtitles ?? []) {
				const track = document.createElement("track");
				track.kind = "subtitles";
				track.src = subtitles.uri;
				track.srclang = subtitles.language;
				track.label = subtitles.label ?? subtitles.language;
				video.append(track);
			}
		}
		this.#emit("sourceChange", { source: next, oldSource: old });
	}
	/**
	 * HLS plays with the engine of Video.js, loaded only for it. It is hls.js where the browser has
	 * Media Source Extensions, as Chrome's own HLS has no subtitles, and the browser's elsewhere.
	 */
	async #playHls(
		video: HTMLVideoElement,
		source: { uri: string; headers?: Record<string, string>; drm?: DRMOptions },
	) {
		const { HlsJsAdapter } = await import("@videojs/hlsjs-video");
		if (this.#source !== source || this.#released) return;
		const { headers, drm } = source;
		const withHeaders = (wanted: Record<string, string>) => (request: XMLHttpRequest) => {
			for (const [name, value] of Object.entries(wanted)) request.setRequestHeader(name, value);
		};
		const hls = new HlsJsAdapter();
		hls.preload = "auto";
		hls.attach(video);
		// Its errors, such as a missing playlist, do not come from the element.
		hls.addEventListener("error", () => {
			if (this.#tellsError || this.#hls !== hls || !hls.error) return;
			this.#tellsError = true;
			video.dispatchEvent(new Event("error"));
			this.#tellsError = false;
		});
		// Its list of qualities is there once it starts to load.
		hls.addEventListener(
			"loadstart",
			() => {
				for (const event of QUALITY_EVENTS) {
					hls.videoRenditions?.addEventListener(event, () => {
						if (this.#hls === hls) video.dispatchEvent(new Event("qualitychange"));
					});
				}
			},
			{ once: true },
		);
		this.#hls = hls;
		hls.source = {
			...this.#limit(),
			src: source.uri,
			type: "application/vnd.apple.mpegurl",
			...(drm
				? {
						drm: {
							[KEY_SYSTEMS[drm.type]]: {
								licenseUrl: drm.licenseServer,
								...(drm.certificateUrl ? { serverCertificateUrl: drm.certificateUrl } : {}),
							},
						},
					}
				: {}),
			engine: {
				hlsJs: {
					...(headers ? { xhrSetup: withHeaders(headers) } : {}),
					...(drm?.headers ? { licenseXhrSetup: withHeaders(drm.headers) } : {}),
				},
			},
		};
	}
	async replaceAsync(source: VideoSource): Promise<void> {
		this.replace(source);
	}
	seekBy(seconds: number): void {
		const video = this.#alive();
		if (video) video.currentTime = Math.max(0, video.currentTime + seconds);
	}
	replay(): void {
		const video = this.#alive();
		if (!video) return;
		video.currentTime = 0;
		this.play();
	}
	addListener<Event extends keyof VideoPlayerEvents>(
		event: Event,
		listener: (data: VideoPlayerEvents[Event]) => void,
	): { remove(): void } {
		let listeners = this.#listeners.get(event);
		if (!listeners) {
			listeners = new Set();
			this.#listeners.set(event, listeners);
		}
		listeners.add(listener);
		return { remove: () => listeners.delete(listener) };
	}
	release(): void {
		if (this.#released) return;
		this.#released = true;
		clearInterval(this.#timer);
		this.#hls?.destroy();
		this.#listeners.clear();
		const video = this.video;
		if (!video) return;
		video.pause();
		video.removeAttribute("src");
		video.load();
		video.remove();
	}
}

export function createVideoPlayer(source: VideoSource): VideoPlayer {
	return new WebVideoPlayer(source);
}

export function useVideoPlayer(
	source: VideoSource,
	setup?: (player: VideoPlayer) => void,
): VideoPlayer {
	const player = new WebVideoPlayer(source);
	try {
		onDestroy(() => player.release());
	} catch {
		player.release();
		throw new Error("useVideoPlayer works only while a component starts. Use createVideoPlayer");
	}
	setup?.(player);
	return player;
}

export const VideoView = View as unknown as VideoViewComponent;

export function isPictureInPictureSupported(): boolean {
	return typeof document !== "undefined" && document.pictureInPictureEnabled === true;
}

export function createVideoPool(size = 3): VideoPool {
	return makePool(size, (source) => new WebVideoPlayer(source));
}

/** The browser keeps its own cache, which a page cannot clear. */
export const clearVideoCacheAsync = async (): Promise<void> => {};
export const setVideoCacheSizeAsync = async (_bytes: number): Promise<void> => {};
export const getCurrentVideoCacheSize = (): number => 0;
