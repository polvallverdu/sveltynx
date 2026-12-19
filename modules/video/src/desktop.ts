import { createSubscriber } from "svelte/reactivity";
import { reportError } from "sveltynx/internal/shell";
import { type NativeValue, nativeModule } from "sveltynx/module";
import { registerVideoKey, sourceOf } from "./player.js";
import type {
	AudioTrack,
	SubtitleTrack,
	VideoPlayer,
	VideoPlayerEvents,
	VideoPlayerStatus,
	VideoSize,
	VideoSource,
	VideoTrack,
} from "./types.js";

type Event = keyof VideoPlayerEvents;

interface State {
	revision: number;
	endCount: number;
	playing: boolean;
	status: VideoPlayerStatus;
	error: string | null;
	currentTime: number;
	duration: number;
	bufferedPosition: number;
	isLive: boolean;
	currentLiveTimestamp: number | null;
	currentOffsetFromLive: number | null;
	loop: boolean;
	muted: boolean;
	volume: number;
	playbackRate: number;
	preservesPitch: boolean;
	staysActiveInBackground: boolean;
	timeUpdateEventInterval: number;
	maxResolution: VideoSize | null;
	availableSubtitleTracks: SubtitleTrack[];
	subtitleTrack: SubtitleTrack | null;
	availableAudioTracks: AudioTrack[];
	audioTrack: AudioTrack | null;
	availableVideoTracks: VideoTrack[];
	videoTrack: VideoTrack | null;
	preferredVideoTrack: VideoTrack | null;
}

const video = nativeModule("Video");
let nextKey = Math.floor(Math.random() * 0x40000000);

const same = (left: unknown, right: unknown) => JSON.stringify(left) === JSON.stringify(right);

export class DesktopVideoPlayer implements VideoPlayer {
	#key = ++nextKey;
	#source: VideoSource = null;
	#revision = 0;
	#state: State = {
		revision: 0,
		endCount: 0,
		playing: false,
		status: "idle",
		error: null,
		currentTime: 0,
		duration: 0,
		bufferedPosition: 0,
		isLive: false,
		currentLiveTimestamp: null,
		currentOffsetFromLive: null,
		loop: false,
		muted: false,
		volume: 1,
		playbackRate: 1,
		preservesPitch: true,
		staysActiveInBackground: false,
		timeUpdateEventInterval: 0,
		maxResolution: null,
		availableSubtitleTracks: [],
		subtitleTrack: null,
		availableAudioTracks: [],
		audioTrack: null,
		availableVideoTracks: [],
		videoTrack: null,
		preferredVideoTrack: null,
	};
	#released = false;
	#subscription = video.on<State>(`state:${this.#key}`, (state) => {
		if (state.revision === this.#revision) {
			this.#accept({
				...state,
				error: state.error ?? null,
				currentLiveTimestamp: state.currentLiveTimestamp ?? null,
				currentOffsetFromLive: state.currentOffsetFromLive ?? null,
				maxResolution: state.maxResolution ?? null,
				subtitleTrack: state.subtitleTrack ?? null,
				audioTrack: state.audioTrack ?? null,
				videoTrack: state.videoTrack ?? null,
				preferredVideoTrack: state.preferredVideoTrack ?? null,
			});
		}
	});
	#created = video.callAsync("create", this.#key, null);
	#pending = this.#created.catch(() => {});
	#listeners = new Map<Event, Set<(value: never) => void>>();
	#changed: (() => void) | undefined;
	#lastTime = 0;
	#subscribe = createSubscriber((changed) => {
		this.#changed = changed;
		return () => {
			this.#changed = undefined;
		};
	});

	constructor(source: VideoSource) {
		registerVideoKey(this, this.#key);
		void this.#created.catch((error) => this.#fail(error));
		if (sourceOf(source)) this.replace(source);
	}

	#accept(state: State) {
		const old = this.#state;
		this.#state = state;
		this.#changed?.();
		if (old.status !== state.status || old.error !== state.error) {
			this.#emit("statusChange", {
				status: state.status,
				oldStatus: old.status,
				error: state.error ? { message: state.error } : undefined,
			});
			if (state.status === "readyToPlay") {
				this.#emit("sourceLoad", {
					videoSource: this.#source,
					duration: state.duration,
					availableVideoTracks: state.availableVideoTracks,
					availableSubtitleTracks: state.availableSubtitleTracks,
					availableAudioTracks: state.availableAudioTracks,
				});
			}
		}
		if (state.playing !== old.playing)
			this.#emit("playingChange", { isPlaying: state.playing, oldIsPlaying: old.playing });
		if (state.volume !== old.volume)
			this.#emit("volumeChange", { volume: state.volume, oldVolume: old.volume });
		if (state.muted !== old.muted)
			this.#emit("mutedChange", { muted: state.muted, oldMuted: old.muted });
		if (state.playbackRate !== old.playbackRate)
			this.#emit("playbackRateChange", {
				playbackRate: state.playbackRate,
				oldPlaybackRate: old.playbackRate,
			});
		if (!same(state.availableSubtitleTracks, old.availableSubtitleTracks)) {
			this.#emit("availableSubtitleTracksChange", {
				availableSubtitleTracks: state.availableSubtitleTracks,
				oldAvailableSubtitleTracks: old.availableSubtitleTracks,
			});
		}
		if (!same(state.subtitleTrack, old.subtitleTrack))
			this.#emit("subtitleTrackChange", {
				subtitleTrack: state.subtitleTrack,
				oldSubtitleTrack: old.subtitleTrack,
			});
		if (!same(state.videoTrack, old.videoTrack))
			this.#emit("videoTrackChange", {
				videoTrack: state.videoTrack,
				oldVideoTrack: old.videoTrack,
			});
		for (let count = old.endCount; count < state.endCount; count++)
			this.#emit("playToEnd", undefined);
		const now = Date.now();
		if (
			state.timeUpdateEventInterval > 0 &&
			state.currentTime !== old.currentTime &&
			now - this.#lastTime >= 1000 * state.timeUpdateEventInterval
		) {
			this.#lastTime = now;
			this.#emit("timeUpdate", {
				currentTime: state.currentTime,
				bufferedPosition: state.bufferedPosition,
				currentLiveTimestamp: state.currentLiveTimestamp,
				currentOffsetFromLive: state.currentOffsetFromLive,
			});
		}
	}

	#emit<Name extends Event>(name: Name, value: VideoPlayerEvents[Name]) {
		for (const listener of this.#listeners.get(name) ?? []) {
			try {
				listener(value as never);
			} catch (error) {
				reportError(error);
			}
		}
	}

	#fail(error: unknown) {
		if (!this.#released)
			this.#accept({
				...this.#state,
				playing: false,
				status: "error",
				error: error instanceof Error ? error.message : String(error),
			});
	}

	#command(method: string, ...args: NativeValue[]): Promise<void> {
		if (this.#released) return Promise.reject(new Error("This video player was released"));
		const next = this.#pending
			.then(() => this.#created)
			.then(() => video.callAsync<void>(method, this.#key, ...args));
		this.#pending = next.catch(() => {});
		return next;
	}

	#send(method: string, ...args: NativeValue[]) {
		void this.#command(method, ...args).catch((error) => this.#fail(error));
	}

	#read<Key extends keyof State>(key: Key): State[Key] {
		this.#subscribe();
		return this.#state[key];
	}

	#set<Key extends keyof State>(key: Key, value: State[Key]) {
		if (this.#released) throw new Error("This video player was released");
		this.#accept({ ...this.#state, [key]: value });
		// Lynxtron may omit null object fields during bridge serialization.
		this.#send("set", { [key]: value === null ? false : value } as NativeValue);
	}

	get playing() {
		return this.#read("playing");
	}
	get status() {
		return this.#read("status");
	}
	get error() {
		const message = this.#read("error");
		return message ? { message } : null;
	}
	get currentTime() {
		return this.#read("currentTime");
	}
	set currentTime(value) {
		this.#set("currentTime", Math.max(0, value));
	}
	get duration() {
		return this.#read("duration");
	}
	get bufferedPosition() {
		return this.#read("bufferedPosition");
	}
	get isLive() {
		return this.#read("isLive");
	}
	get loop() {
		return this.#read("loop");
	}
	set loop(value) {
		this.#set("loop", value);
	}
	get muted() {
		return this.#read("muted");
	}
	set muted(value) {
		this.#set("muted", value);
	}
	get volume() {
		return this.#read("volume");
	}
	set volume(value) {
		this.#set("volume", Math.min(1, Math.max(0, value)));
	}
	get playbackRate() {
		return this.#read("playbackRate");
	}
	set playbackRate(value) {
		this.#set("playbackRate", Math.min(16, Math.max(0.1, value)));
	}
	get preservesPitch() {
		return this.#read("preservesPitch");
	}
	set preservesPitch(value) {
		this.#set("preservesPitch", value);
	}
	get staysActiveInBackground() {
		return this.#read("staysActiveInBackground");
	}
	set staysActiveInBackground(value) {
		this.#set("staysActiveInBackground", value);
	}
	get timeUpdateEventInterval() {
		return this.#read("timeUpdateEventInterval");
	}
	set timeUpdateEventInterval(value) {
		this.#set("timeUpdateEventInterval", Math.max(0, value));
	}
	get availableSubtitleTracks() {
		return this.#read("availableSubtitleTracks");
	}
	get subtitleTrack() {
		return this.#read("subtitleTrack");
	}
	set subtitleTrack(value) {
		this.#set("subtitleTrack", value);
	}
	get availableAudioTracks() {
		return this.#read("availableAudioTracks");
	}
	get audioTrack() {
		return this.#read("audioTrack");
	}
	set audioTrack(value) {
		this.#set("audioTrack", value);
	}
	get availableVideoTracks() {
		return this.#read("availableVideoTracks");
	}
	get videoTrack() {
		return this.#read("videoTrack");
	}
	get preferredVideoTrack() {
		return this.#read("preferredVideoTrack");
	}
	set preferredVideoTrack(value) {
		this.#set("preferredVideoTrack", value);
	}
	get maxResolution() {
		return this.#read("maxResolution");
	}
	set maxResolution(value) {
		this.#set("maxResolution", value);
	}

	play() {
		this.#send("play");
	}
	pause() {
		this.#send("pause");
	}
	replay() {
		this.#send("replay");
	}
	seekBy(seconds: number) {
		this.#send("seekBy", seconds);
	}
	replace(source: VideoSource) {
		void this.replaceAsync(source).catch(() => {});
	}

	async replaceAsync(source: VideoSource) {
		if (this.#released) throw new Error("This video player was released");
		const normalized = sourceOf(source);
		const oldSource = this.#source;
		this.#source = normalized;
		const revision = ++this.#revision;
		this.#accept({
			...this.#state,
			revision,
			status: normalized ? "loading" : "idle",
			error: null,
			playing: false,
			currentTime: 0,
			duration: 0,
			bufferedPosition: 0,
			isLive: false,
			currentLiveTimestamp: null,
			currentOffsetFromLive: null,
			availableSubtitleTracks: [],
			subtitleTrack: null,
			availableAudioTracks: [],
			audioTrack: null,
			availableVideoTracks: [],
			videoTrack: null,
			preferredVideoTrack: null,
		});
		this.#lastTime = 0;
		this.#emit("sourceChange", { source: normalized, oldSource });
		try {
			await this.#command("replace", normalized as NativeValue, revision);
		} catch (error) {
			if (revision === this.#revision) this.#fail(error);
			throw error;
		}
	}

	addListener<Name extends Event>(event: Name, listener: (value: VideoPlayerEvents[Name]) => void) {
		let existing = this.#listeners.get(event);
		if (!existing) {
			existing = new Set();
			this.#listeners.set(event, existing);
		}
		existing.add(listener);
		return {
			remove: () => {
				existing.delete(listener);
			},
		};
	}

	release() {
		if (this.#released) return;
		void this.#command("release").catch(reportError);
		this.#released = true;
		this.#subscription.remove();
		this.#listeners.clear();
		this.#state = { ...this.#state, playing: false };
		this.#changed?.();
	}
}
