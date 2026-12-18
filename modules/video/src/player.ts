import { onDestroy } from "svelte";
import { createSubscriber } from "svelte/reactivity";
import { type NativeValue, nativeModule, type Subscription } from "sveltynx/module";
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

/** All that a component can show, which the phone sends in one event. */
interface State {
	playing: boolean;
	status: VideoPlayerStatus;
	error: string | null;
	currentTime: number;
	duration: number;
	bufferedPosition: number;
	isLive: boolean;
	loop: boolean;
	muted: boolean;
	volume: number;
	playbackRate: number;
	availableSubtitleTracks: SubtitleTrack[];
	subtitleTrack: SubtitleTrack | null;
	availableAudioTracks: AudioTrack[];
	audioTrack: AudioTrack | null;
	availableVideoTracks: VideoTrack[];
	videoTrack: VideoTrack | null;
	preferredVideoTrack: VideoTrack | null;
}

/** The methods of the phone's player. Its values are read through `value` and `assign`. */
interface Methods {
	play(): void;
	pause(): void;
	replace(source: VideoSource): void;
	seekBy(seconds: number): void;
	replay(): void;
}

const Native = nativeModule("Video").class<Methods, [source: NativeValue]>("VideoPlayer");

/** The plain values the phone takes. `null` and a source without an address are nothing. */
export function sourceOf(source: VideoSource): Exclude<VideoSource, string> {
	if (source == null) return null;
	if (typeof source === "string") return source ? { uri: source } : null;
	return source.uri ? source : null;
}

/** What `<VideoView>` names a player by. */
const keys = new WeakMap<object, number>();
export function registerVideoKey(player: VideoPlayer, key: number): void {
	keys.set(player, key);
}
export const keyOf = (player: VideoPlayer | null): number => (player && keys.get(player)) ?? 0;

/** A player of the phone: Media3 on Android, AVPlayer on iOS. */
export class NativeVideoPlayer extends Native implements VideoPlayer {
	#state: State | undefined;
	#live = false;
	#changed: (() => void) | undefined;
	#subscribe = createSubscriber((changed) => {
		const subscription = this.addListener<State>("state", (state) => {
			this.#state = state;
			changed();
		});
		this.#changed = changed;
		this.#live = true;
		this.#state = this.#value("state");
		return () => {
			this.#live = false;
			this.#changed = undefined;
			subscription.remove();
		};
	});

	constructor(source: VideoSource) {
		super(sourceOf(source) as NativeValue);
		registerVideoKey(this, this.#value("key"));
	}

	/** The phone's property, past the reactive one of this class. */
	#value<Value>(name: string): Value {
		return Reflect.get(Native.prototype, name, this) as Value;
	}

	#assign<Key extends keyof State>(name: Key, value: State[Key]): void {
		Reflect.set(Native.prototype, name, value, this);
		if (this.#state) this.#state = { ...this.#state, [name]: value };
		this.#changed?.();
	}

	/** Inside an effect the values come by events. Elsewhere they are asked for. */
	#read(): State {
		this.#subscribe();
		if (!this.#live || !this.#state) this.#state = this.#value<State>("state");
		return this.#state;
	}

	get playing() {
		return this.#read().playing;
	}
	get status() {
		return this.#read().status;
	}
	get error() {
		const { error } = this.#read();
		return error ? { message: error } : null;
	}
	get currentTime() {
		return this.#read().currentTime;
	}
	set currentTime(seconds: number) {
		this.#assign("currentTime", Math.max(0, seconds));
	}
	get duration() {
		return this.#read().duration;
	}
	get bufferedPosition() {
		return this.#read().bufferedPosition;
	}
	get isLive() {
		return this.#read().isLive;
	}
	get loop() {
		return this.#read().loop;
	}
	set loop(loop: boolean) {
		this.#assign("loop", loop);
	}
	get muted() {
		return this.#read().muted;
	}
	set muted(muted: boolean) {
		this.#assign("muted", muted);
	}
	get volume() {
		return this.#read().volume;
	}
	set volume(volume: number) {
		this.#assign("volume", Math.min(1, Math.max(0, volume)));
	}
	get playbackRate() {
		return this.#read().playbackRate;
	}
	set playbackRate(rate: number) {
		this.#assign("playbackRate", Math.min(16, Math.max(0.1, rate)));
	}
	get preservesPitch() {
		return this.#value<boolean>("preservesPitch");
	}
	set preservesPitch(preserves: boolean) {
		Reflect.set(Native.prototype, "preservesPitch", preserves, this);
	}
	get staysActiveInBackground() {
		return this.#value<boolean>("staysActiveInBackground");
	}
	set staysActiveInBackground(stays: boolean) {
		Reflect.set(Native.prototype, "staysActiveInBackground", stays, this);
	}
	get timeUpdateEventInterval() {
		return this.#value<number>("timeUpdateEventInterval");
	}
	set timeUpdateEventInterval(seconds: number) {
		Reflect.set(Native.prototype, "timeUpdateEventInterval", seconds, this);
	}
	get availableSubtitleTracks() {
		return this.#read().availableSubtitleTracks;
	}
	get subtitleTrack() {
		return this.#read().subtitleTrack;
	}
	set subtitleTrack(track: SubtitleTrack | null) {
		this.#assign("subtitleTrack", track);
	}
	get availableAudioTracks() {
		return this.#read().availableAudioTracks;
	}
	get audioTrack() {
		return this.#read().audioTrack;
	}
	set audioTrack(track: AudioTrack | null) {
		this.#assign("audioTrack", track);
	}
	get availableVideoTracks() {
		return this.#read().availableVideoTracks;
	}
	get videoTrack() {
		return this.#read().videoTrack;
	}
	get preferredVideoTrack() {
		return this.#read().preferredVideoTrack;
	}
	set preferredVideoTrack(track: VideoTrack | null) {
		this.#assign("preferredVideoTrack", track);
	}
	get maxResolution() {
		return this.#value<VideoSize | null>("maxResolution");
	}
	set maxResolution(size: VideoSize | null) {
		Reflect.set(Native.prototype, "maxResolution", size, this);
	}

	override replace(source: VideoSource): void {
		super.replace(sourceOf(source));
		this.#changed?.();
	}
	async replaceAsync(source: VideoSource): Promise<void> {
		this.replace(source);
	}

	override addListener<Event extends keyof VideoPlayerEvents>(
		event: Event,
		listener: (data: VideoPlayerEvents[Event]) => void,
	): Subscription;
	override addListener<Data>(event: string, listener: (data: Data) => void): Subscription;
	override addListener(event: string, listener: (data: never) => void): Subscription {
		return super.addListener(event, listener);
	}

	override release(): void {
		if (this.#state) this.#state = { ...this.#state, playing: false };
		super.release();
	}
}

/** A player that ends with the component that made it. */
export function owned<Player extends VideoPlayer>(player: Player): Player {
	try {
		onDestroy(() => player.release());
	} catch {
		player.release();
		throw new Error("useVideoPlayer works only while a component starts. Use createVideoPlayer");
	}
	return player;
}
