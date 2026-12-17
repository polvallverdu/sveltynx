/// <reference lib="dom" />
import { type PermissionResponse, PermissionStatus } from "sveltynx/module";
import { owned } from "./player.js";
import { Recorder, type RecorderBackend } from "./recorder.js";
import { RecordingPresets } from "./recording.js";
import type { AudioRecorder, RecorderState, RecordingOptions, RecordingStatus } from "./types.js";

let count = 0;

/** The levels come 10 times a second, as on the phones. */
const INTERVAL = 100;

/** A recorder in the browser: MediaRecorder for the file, and an analyser for the levels. */
function webRecorder(id: string, first: Partial<RecordingOptions>): RecorderBackend {
	let options = first;
	let stream: MediaStream | undefined;
	let recorder: MediaRecorder | undefined;
	let context: AudioContext | undefined;
	let analyser: AnalyserNode | undefined;
	let samples: Float32Array<ArrayBuffer> | undefined;
	let chunks: Blob[] = [];
	let url: string | null = null;
	let before = 0;
	let since = 0;
	let timer: ReturnType<typeof setTimeout> | undefined;
	let ticker: ReturnType<typeof setInterval> | undefined;
	const watchers = new Set<(status: RecorderState) => void>();
	const listeners = new Set<(status: RecordingStatus) => void>();

	const recording = () => recorder?.state === "recording";
	const elapsed = () => before + (recording() ? performance.now() - since : 0);

	function metering(): number {
		if (!analyser || !samples || !recording()) return -160;
		analyser.getFloatTimeDomainData(samples);
		let sum = 0;
		for (const sample of samples) sum += sample * sample;
		const rms = Math.sqrt(sum / samples.length);
		return rms > 0 ? Math.max(-160, Math.min(0, 20 * Math.log10(rms))) : -160;
	}

	function status(): RecorderState {
		const state: RecorderState = {
			canRecord: recorder !== undefined,
			isRecording: recording(),
			durationMillis: Math.round(elapsed()),
			url,
		};
		if (options.isMeteringEnabled) state.metering = metering();
		return state;
	}

	function changed() {
		if (watchers.size === 0) return;
		const now = status();
		for (const watcher of watchers) watcher(now);
	}

	function tick() {
		clearInterval(ticker);
		ticker = undefined;
		if (watchers.size > 0 && recording()) ticker = setInterval(changed, INTERVAL);
		changed();
	}

	function tell(state: RecordingStatus) {
		for (const listener of listeners) listener(state);
	}

	function close() {
		clearTimeout(timer);
		clearInterval(ticker);
		ticker = undefined;
		for (const track of stream?.getTracks() ?? []) track.stop();
		void context?.close();
		stream = undefined;
		recorder = undefined;
		context = undefined;
		analyser = undefined;
	}

	async function prepare(next?: Partial<RecordingOptions>) {
		if (recording()) throw new Error("The recorder is recording");
		if (next) options = next;
		close();
		if (typeof navigator === "undefined" || !navigator.mediaDevices) {
			throw new Error("This browser cannot record");
		}
		stream = await navigator.mediaDevices.getUserMedia({ audio: true });
		const web = { ...RecordingPresets.HIGH_QUALITY.web, ...options.web };
		const mimeType =
			web.mimeType && MediaRecorder.isTypeSupported(web.mimeType) ? web.mimeType : undefined;
		recorder = new MediaRecorder(stream, {
			mimeType,
			audioBitsPerSecond: web.bitsPerSecond ?? options.bitRate,
		});
		recorder.ondataavailable = (event) => chunks.push(event.data);
		recorder.onerror = () => {
			close();
			tell({ id, isFinished: true, hasError: true, error: "The recorder stopped", url: null });
			changed();
		};
		if (options.isMeteringEnabled) {
			context = new AudioContext();
			analyser = context.createAnalyser();
			analyser.fftSize = 1024;
			samples = new Float32Array(analyser.fftSize);
			context.createMediaStreamSource(stream).connect(analyser);
		}
		chunks = [];
		before = 0;
		if (url) URL.revokeObjectURL(url);
		url = null;
		changed();
	}

	async function stop(): Promise<RecorderState> {
		clearTimeout(timer);
		const made = recorder;
		if (!made || made.state === "inactive") return status();
		before = elapsed();
		const done = new Promise<void>((resolve) =>
			made.addEventListener("stop", () => resolve(), { once: true }),
		);
		made.stop();
		await done;
		url = URL.createObjectURL(new Blob(chunks, { type: made.mimeType }));
		chunks = [];
		close();
		tell({ id, isFinished: true, hasError: false, error: null, url });
		tick();
		return status();
	}

	return {
		status,
		watch(watcher) {
			watchers.add(watcher);
			tick();
			return () => {
				watchers.delete(watcher);
				tick();
			};
		},
		onRecording(listener) {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
		prepare,
		record(seconds) {
			const start = () => {
				const made = recorder;
				if (!made) return;
				if (made.state === "inactive") made.start(250);
				else if (made.state === "paused") made.resume();
				since = performance.now();
				void context?.resume();
				clearTimeout(timer);
				if (seconds !== undefined) timer = setTimeout(() => void stop(), seconds * 1000);
				tick();
			};
			if (recorder) start();
			else
				prepare().then(start, (error: Error) => {
					tell({ id, isFinished: true, hasError: true, error: error.message, url: null });
				});
		},
		pause() {
			if (!recording()) return;
			clearTimeout(timer);
			before = elapsed();
			recorder?.pause();
			tick();
		},
		stop,
		release() {
			if (recorder && recorder.state !== "inactive") recorder.stop();
			close();
			if (url) URL.revokeObjectURL(url);
			watchers.clear();
			listeners.clear();
		},
	};
}

/** The server renders a page without a microphone. */
function serverRecorder(): RecorderBackend {
	const state: RecorderState = {
		canRecord: false,
		isRecording: false,
		durationMillis: 0,
		url: null,
	};
	const nothing = () => {};
	return {
		status: () => state,
		watch: () => nothing,
		onRecording: () => nothing,
		prepare: async () => {
			throw new Error("A page cannot record while the server renders it");
		},
		record: nothing,
		pause: nothing,
		stop: async () => state,
		release: nothing,
	};
}

/** Records the microphone. It lives until `release()`. */
export function createAudioRecorder(
	options: Partial<RecordingOptions> = {},
	statusListener?: (status: RecordingStatus) => void,
): AudioRecorder {
	const id = `r${++count}`;
	const backend =
		typeof MediaRecorder === "undefined" ? serverRecorder() : webRecorder(id, options);
	const recorder = new Recorder(id, backend);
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

const response = (status: PermissionStatus): PermissionResponse => ({
	status,
	granted: status === PermissionStatus.GRANTED,
	canAskAgain: status !== PermissionStatus.DENIED,
	expires: "never",
});

export async function getRecordingPermissionsAsync(): Promise<PermissionResponse> {
	try {
		const permissions = typeof navigator === "undefined" ? undefined : navigator.permissions;
		const state = (await permissions?.query({ name: "microphone" as PermissionName }))?.state;
		if (state === "granted" || state === "denied") return response(state as PermissionStatus);
	} catch {
		// Some browsers do not tell about the microphone.
	}
	return response(PermissionStatus.UNDETERMINED);
}

export async function requestRecordingPermissionsAsync(): Promise<PermissionResponse> {
	const known = await getRecordingPermissionsAsync();
	if (known.status !== PermissionStatus.UNDETERMINED) return known;
	// A browser asks only when a page wants the microphone.
	try {
		const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
		for (const track of stream.getTracks()) track.stop();
		return response(PermissionStatus.GRANTED);
	} catch {
		return response(PermissionStatus.DENIED);
	}
}
