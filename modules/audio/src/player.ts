import { onDestroy } from "svelte";
import { createSubscriber } from "svelte/reactivity";
import type {
	AudioEvents,
	AudioLockScreenOptions,
	AudioMetadata,
	AudioPlayer,
	AudioPlaylist,
	AudioPlaylistEvents,
	AudioPlaylistLoopMode,
	AudioPlaylistStatus,
	AudioSource,
	AudioStatus,
} from "./types.js";

/** What the phone or the browser tells about a player. A single sound is a list of one. */
export interface NativeStatus extends Omit<AudioPlaylistStatus, "loop"> {
	loop: AudioPlaylistLoopMode;
}

export type Source = {
	uri: string;
	headers?: Record<string, string>;
};

/** What a player needs from the phone or the browser. */
export interface Backend {
	/** The status now. */
	status(): NativeStatus;
	/** Calls `changed` with each new status until the returned function is called. */
	watch(changed: (status: NativeStatus) => void): () => void;
	play(): void;
	pause(): void;
	seekTo(seconds: number): Promise<void>;
	set(values: {
		volume?: number;
		muted?: boolean;
		loop?: AudioPlaylistLoopMode;
		rate?: number;
	}): void;
	replace(sources: Source[]): void;
	add(source: Source, index?: number): void;
	removeAt(index: number): void;
	skipTo(index: number): void;
	next(): void;
	previous(): void;
	lockScreen(active: boolean, metadata?: AudioMetadata, options?: AudioLockScreenOptions): void;
	lockScreenMetadata(metadata: AudioMetadata): void;
	remove(): void;
}

/** The reactive part, which players and lists share. */
abstract class Base {
	readonly id: string;
	protected backend: Backend;
	#status: NativeStatus;
	#live = false;
	#removed = false;
	#changed: (() => void) | undefined;
	#subscribe = createSubscriber((changed) => {
		this.#changed = changed;
		this.#live = true;
		this.#status = this.backend.status();
		const stop = this.backend.watch((status) => {
			this.#status = status;
			changed();
		});
		return () => {
			this.#live = false;
			this.#changed = undefined;
			stop();
		};
	});

	constructor(id: string, backend: Backend) {
		this.id = id;
		this.backend = backend;
		this.#status = backend.status();
	}

	/** Inside an effect the status comes by events. Outside it is asked for. */
	protected read(): NativeStatus {
		this.#subscribe();
		if (!this.#live && !this.#removed) this.#status = this.backend.status();
		return this.#status;
	}

	protected set(values: Partial<NativeStatus>, sent: Parameters<Backend["set"]>[0]): void {
		this.alive();
		this.backend.set(sent);
		this.#status = { ...this.#status, ...values };
		this.#changed?.();
	}

	protected alive(): void {
		if (this.#removed) throw new Error("This audio player was removed");
	}

	get playing() {
		return this.read().playing;
	}
	get currentTime() {
		return this.read().currentTime;
	}
	get duration() {
		return this.read().duration;
	}
	get isLoaded() {
		return this.read().isLoaded;
	}
	get isBuffering() {
		return this.read().isBuffering;
	}
	get volume() {
		return this.read().volume;
	}
	set volume(volume: number) {
		const value = Math.min(1, Math.max(0, volume));
		this.set({ volume: value }, { volume: value });
	}
	get muted() {
		return this.read().muted;
	}
	set muted(muted: boolean) {
		this.set({ muted }, { muted });
	}
	get playbackRate() {
		return this.read().playbackRate;
	}

	play(): void {
		this.alive();
		this.backend.play();
	}
	pause(): void {
		this.alive();
		this.backend.pause();
	}
	seekTo(seconds: number): Promise<void> {
		this.alive();
		return this.backend.seekTo(Math.max(0, seconds));
	}
	setPlaybackRate(rate: number): void {
		const value = Math.min(2, Math.max(0.1, rate));
		this.set({ playbackRate: value }, { rate: value });
	}
	setActiveForLockScreen(
		active: boolean,
		metadata?: AudioMetadata,
		options?: AudioLockScreenOptions,
	): void {
		this.alive();
		this.backend.lockScreen(active, metadata, options);
	}
	updateLockScreenMetadata(metadata: AudioMetadata): void {
		this.alive();
		this.backend.lockScreenMetadata(metadata);
	}
	clearLockScreenControls(): void {
		this.alive();
		this.backend.lockScreen(false);
	}

	protected end(): void {
		if (this.#removed) return;
		this.#removed = true;
		this.backend.remove();
		this.#status = { ...this.#status, playing: false, isBuffering: false };
	}
}

export class Player extends Base implements AudioPlayer {
	get paused() {
		return !this.read().playing;
	}
	get loop() {
		return this.read().loop !== "none";
	}
	set loop(loop: boolean) {
		const mode = loop ? "single" : "none";
		this.set({ loop: mode }, { loop: mode });
	}
	get currentStatus(): AudioStatus {
		return playerStatus(this.read());
	}
	replace(source: AudioSource): void {
		this.alive();
		this.backend.replace(sourcesOf([source]));
	}
	addListener<Event extends keyof AudioEvents>(
		_event: Event,
		listener: (data: AudioEvents[Event]) => void,
	): { remove(): void } {
		this.alive();
		return { remove: this.backend.watch((status) => listener(playerStatus(status))) };
	}
	remove(): void {
		this.end();
	}
}

const playerStatus = ({
	muted,
	loop,
	currentIndex,
	trackCount,
	...status
}: NativeStatus): AudioStatus => ({
	...status,
	mute: muted,
	loop: loop !== "none",
});

export class Playlist extends Base implements AudioPlaylist {
	get currentIndex() {
		return this.read().currentIndex;
	}
	get trackCount() {
		return this.read().trackCount;
	}
	get loop() {
		return this.read().loop;
	}
	set loop(loop: AudioPlaylistLoopMode) {
		this.set({ loop }, { loop });
	}
	get currentStatus(): AudioPlaylistStatus {
		return { ...this.read() };
	}
	next(): void {
		this.alive();
		this.backend.next();
	}
	previous(): void {
		this.alive();
		this.backend.previous();
	}
	skipTo(index: number): void {
		this.alive();
		this.backend.skipTo(index);
	}
	add(source: AudioSource): void {
		this.alive();
		const [one] = sourcesOf([source]);
		if (one) this.backend.add(one);
	}
	insert(source: AudioSource, index: number): void {
		this.alive();
		const [one] = sourcesOf([source]);
		if (one) this.backend.add(one, index);
	}
	remove(index: number): void {
		this.alive();
		this.backend.removeAt(index);
	}
	clear(): void {
		this.alive();
		this.backend.replace([]);
	}
	addListener<Event extends keyof AudioPlaylistEvents>(
		event: Event,
		listener: (data: AudioPlaylistEvents[Event]) => void,
	): { remove(): void } {
		this.alive();
		if (event === "playlistStatusUpdate") {
			return {
				remove: this.backend.watch((status) => (listener as (s: NativeStatus) => void)(status)),
			};
		}
		let index = this.backend.status().currentIndex;
		return {
			remove: this.backend.watch(({ currentIndex }) => {
				if (currentIndex === index) return;
				const previousIndex = index;
				index = currentIndex;
				(listener as (data: AudioPlaylistEvents["trackChanged"]) => void)({
					previousIndex,
					currentIndex,
				});
			}),
		};
	}
	destroy(): void {
		this.end();
	}
}

/** The sources that can play. `null` and a source without an address are none. */
export function sourcesOf(sources: AudioSource[]): Source[] {
	return sources.flatMap((source): Source[] => {
		if (source == null) return [];
		if (typeof source === "string") return [{ uri: source }];
		return source.uri ? [{ uri: source.uri, headers: source.headers }] : [];
	});
}

/** A player or list that ends with the component that made it. */
export function owned<Made>(made: Made, name: string, end: (made: Made) => void): Made {
	try {
		onDestroy(() => end(made));
	} catch {
		throw new Error(`${name} works only while a component starts. Use the create function`);
	}
	return made;
}
