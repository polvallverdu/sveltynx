import { device } from "sveltynx/device";
import { NativeError, nativeModule, type Subscription } from "sveltynx/module";
import type { SpeechOptions, Voice } from "./types.js";

export * from "./types.js";

type SpeechEvent = {
	type: "started" | "boundary" | "done" | "stopped" | "error";
	id: string;
	charIndex?: number;
	charLength?: number;
	error?: string;
};

const speech = nativeModule("Speech");

const callbacks = new Map<string, SpeechOptions>();
let nextId = 1;
let subscription: Subscription | undefined;

/** Listens only while a text is waiting or being read. */
function listen(): void {
	subscription ??= speech.on<SpeechEvent>("event", (event) => {
		const options = callbacks.get(event.id);
		if (!options) return;
		if (event.type === "started") options.onStart?.();
		else if (event.type === "boundary") {
			(options.onBoundary as ((event: unknown) => void) | null | undefined)?.({
				charIndex: event.charIndex,
				charLength: event.charLength,
			});
		} else {
			if (event.type === "done") options.onDone?.();
			else if (event.type === "stopped") options.onStopped?.();
			else options.onError?.(new Error(event.error));
			forget(event.id);
		}
	});
}

function forget(id: string): void {
	callbacks.delete(id);
	if (callbacks.size === 0) {
		subscription?.remove();
		subscription = undefined;
	}
}

/** The longest text that `speak` takes. */
export const maxSpeechInputLength: number = (() => {
	try {
		return speech.call<number>("maxSpeechInputLength") || Number.MAX_VALUE;
	} catch {
		return Number.MAX_VALUE;
	}
})();

/** Reads the text aloud. It returns at once, and a text that comes while one is read waits. */
export function speak(text: string, options: SpeechOptions = {}): void {
	const id = String(nextId++);
	callbacks.set(id, options);
	listen();
	const { language, pitch, rate, voice, volume, useApplicationAudioSession } = options;
	speech
		.callAsync("speak", id, text, {
			language,
			pitch,
			rate,
			voice,
			volume,
			useApplicationAudioSession,
		})
		.catch((error: unknown) => {
			forget(id);
			options.onError?.(error instanceof Error ? error : new Error(String(error)));
		});
}

export async function getAvailableVoicesAsync(): Promise<Voice[]> {
	return speech.callAsync("getVoices");
}

export async function isSpeakingAsync(): Promise<boolean> {
	return speech.callAsync("isSpeaking");
}

/** Stops the text that is read, and those that wait. */
export async function stop(): Promise<void> {
	await speech.callAsync("stop");
}

/** Available on iOS, macOS, and the web. */
export async function pause(): Promise<void> {
	if (device.platform === "android") throw unavailable("pause");
	await speech.callAsync("pause");
}

/** Available on iOS, macOS, and the web. */
export async function resume(): Promise<void> {
	if (device.platform === "android") throw unavailable("resume");
	await speech.callAsync("resume");
}

const unavailable = (name: string) =>
	new NativeError(
		"ERR_UNAVAILABLE",
		`The method or property Speech.${name} is not available on ${device.platform}, are you sure you've linked all the native dependencies properly?`,
	);
