import { onDestroy } from "svelte";
import { createSubscriber } from "svelte/reactivity";
import type { AudioEvents, AudioPlayer, AudioStatus } from "./types.js";

/** What a player needs from the phone or the browser. */
export interface Backend {
	/** The status now. */
	status(): AudioStatus;
	/** Calls `changed` with each new status until the returned function is called. */
	watch(changed: (status: AudioStatus) => void): () => void;
	play(): void;
	pause(): void;
	seekTo(seconds: number): Promise<void>;
	set(values: { volume?: number; muted?: boolean; loop?: boolean; rate?: number }): void;
	replace(uri: string | null, headers: Record<string, string> | undefined): void;
	remove(): void;
}

export class Player implements AudioPlayer {
	readonly id: string;
	#backend: Backend;
	#status: AudioStatus;
	#live = false;
	#removed = false;
	#changed: (() => void) | undefined;
	#subscribe = createSubscriber((changed) => {
		this.#changed = changed;
		this.#live = true;
		this.#status = this.#backend.status();
		const stop = this.#backend.watch((status) => {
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
		this.#backend = backend;
		this.#status = backend.status();
	}

	/** Inside an effect the status comes by events. Outside it is asked for. */
	#read(): AudioStatus {
		this.#subscribe();
		if (!this.#live && !this.#removed) this.#status = this.#backend.status();
		return this.#status;
	}

	#set(values: Partial<AudioStatus>, sent: Parameters<Backend["set"]>[0]): void {
		this.#alive();
		this.#backend.set(sent);
		this.#status = { ...this.#status, ...values };
		this.#changed?.();
	}

	#alive(): void {
		if (this.#removed) throw new Error("This audio player was removed");
	}

	get playing() {
		return this.#read().playing;
	}
	get paused() {
		return !this.#read().playing;
	}
	get currentTime() {
		return this.#read().currentTime;
	}
	get duration() {
		return this.#read().duration;
	}
	get isLoaded() {
		return this.#read().isLoaded;
	}
	get isBuffering() {
		return this.#read().isBuffering;
	}
	get currentStatus() {
		return { ...this.#read() };
	}
	get volume() {
		return this.#read().volume;
	}
	set volume(volume: number) {
		const value = Math.min(1, Math.max(0, volume));
		this.#set({ volume: value }, { volume: value });
	}
	get muted() {
		return this.#read().mute;
	}
	set muted(muted: boolean) {
		this.#set({ mute: muted }, { muted });
	}
	get loop() {
		return this.#read().loop;
	}
	set loop(loop: boolean) {
		this.#set({ loop }, { loop });
	}
	get playbackRate() {
		return this.#read().playbackRate;
	}

	play(): void {
		this.#alive();
		this.#backend.play();
	}
	pause(): void {
		this.#alive();
		this.#backend.pause();
	}
	seekTo(seconds: number): Promise<void> {
		this.#alive();
		return this.#backend.seekTo(Math.max(0, seconds));
	}
	replace(source: Parameters<AudioPlayer["replace"]>[0]): void {
		this.#alive();
		const { uri, headers } = sourceOf(source);
		this.#backend.replace(uri, headers);
	}
	setPlaybackRate(rate: number): void {
		const value = Math.min(2, Math.max(0.1, rate));
		this.#set({ playbackRate: value }, { rate: value });
	}
	addListener<Event extends keyof AudioEvents>(
		_event: Event,
		listener: (data: AudioEvents[Event]) => void,
	): { remove(): void } {
		this.#alive();
		return { remove: this.#backend.watch(listener) };
	}
	remove(): void {
		if (this.#removed) return;
		this.#removed = true;
		this.#backend.remove();
		this.#status = { ...this.#status, playing: false, isBuffering: false };
	}
}

export function sourceOf(source: Parameters<AudioPlayer["replace"]>[0]): {
	uri: string | null;
	headers?: Record<string, string>;
} {
	if (source == null) return { uri: null };
	if (typeof source === "string") return { uri: source };
	return { uri: source.uri ?? null, headers: source.headers };
}

/** A player that ends with the component that made it. */
export function ownedPlayer(player: Player): Player {
	try {
		onDestroy(() => player.remove());
	} catch {
		throw new Error("useAudioPlayer works only while a component starts. Use createAudioPlayer");
	}
	return player;
}

let count = 0;
export const nextId = () => `${++count}`;
