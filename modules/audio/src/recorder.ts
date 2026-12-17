import { createSubscriber } from "svelte/reactivity";
import type { AudioRecorder, RecorderState, RecordingOptions, RecordingStatus } from "./types.js";

/** What a recorder needs from the phone or the browser. */
export interface RecorderBackend {
	status(): RecorderState;
	/** Calls `changed` with each new status until the returned function is called. */
	watch(changed: (status: RecorderState) => void): () => void;
	/** Calls `listener` when a recording ends or fails. */
	onRecording(listener: (status: RecordingStatus) => void): () => void;
	prepare(options?: Partial<RecordingOptions>): Promise<void>;
	record(seconds?: number): void;
	pause(): void;
	stop(): Promise<RecorderState>;
	release(): void;
}

export class Recorder implements AudioRecorder {
	readonly id: string;
	#backend: RecorderBackend;
	#status: RecorderState;
	#live = false;
	#released = false;
	#subscribe = createSubscriber((changed) => {
		this.#live = true;
		this.#status = this.#backend.status();
		const stop = this.#backend.watch((status) => {
			this.#status = status;
			changed();
		});
		return () => {
			this.#live = false;
			stop();
		};
	});

	constructor(id: string, backend: RecorderBackend) {
		this.id = id;
		this.#backend = backend;
		this.#status = backend.status();
	}

	#read(): RecorderState {
		this.#subscribe();
		if (!this.#live && !this.#released) this.#status = this.#backend.status();
		return this.#status;
	}

	#alive(): void {
		if (this.#released) throw new Error("This audio recorder was released");
	}

	get isRecording() {
		return this.#read().isRecording;
	}
	get currentTime() {
		return this.#read().durationMillis / 1000;
	}
	get metering() {
		return this.#read().metering;
	}
	get uri() {
		return this.#read().url;
	}

	prepareToRecordAsync(options?: Partial<RecordingOptions>): Promise<void> {
		this.#alive();
		return this.#backend.prepare(options);
	}
	record(): void {
		this.#alive();
		this.#backend.record();
	}
	recordForDuration(seconds: number): void {
		this.#alive();
		this.#backend.record(Math.max(0, seconds));
	}
	pause(): void {
		this.#alive();
		this.#backend.pause();
	}
	async stop(): Promise<void> {
		this.#alive();
		this.#status = await this.#backend.stop();
	}
	getStatus(): RecorderState {
		this.#alive();
		return this.#backend.status();
	}
	addListener(
		event: "recordingStatusUpdate",
		listener: (status: RecordingStatus) => void,
	): { remove(): void } {
		if (event !== "recordingStatusUpdate") throw new Error(`A recorder has no event "${event}"`);
		return { remove: this.#backend.onRecording(listener) };
	}
	release(): void {
		if (this.#released) return;
		this.#released = true;
		this.#backend.release();
	}
}
