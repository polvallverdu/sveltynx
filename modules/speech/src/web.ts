/// <reference lib="dom" />
import { NativeError } from "sveltynx/module";
import { type SpeechOptions, type Voice, VoiceQuality, type WebVoice } from "./types.js";

export * from "./types.js";

const MAX_SPEECH_INPUT_LENGTH = 32767;

export const maxSpeechInputLength: number = MAX_SPEECH_INPUT_LENGTH;

const synthesis = () => (typeof window === "undefined" ? undefined : window.speechSynthesis);

/** A browser fills its list after the page has loaded. */
function getVoices(): Promise<SpeechSynthesisVoice[]> {
	const speechSynthesis = synthesis();
	if (!speechSynthesis) return Promise.resolve([]);
	const voices = speechSynthesis.getVoices();
	if (voices.length > 0) return Promise.resolve(voices);
	return new Promise((resolve) => {
		speechSynthesis.onvoiceschanged = () => resolve(speechSynthesis.getVoices());
	});
}

export function speak(text: string, options: SpeechOptions = {}): void {
	void say(text, options).catch((error: unknown) => {
		if (options.onError) options.onError(error as Error);
		else throw error;
	});
}

async function say(text: string, options: SpeechOptions): Promise<void> {
	if (text.length > MAX_SPEECH_INPUT_LENGTH) {
		throw new NativeError(
			"ERR_SPEECH_INPUT_LENGTH",
			`Speech input text is too long! Limit of input length is: ${MAX_SPEECH_INPUT_LENGTH}`,
		);
	}
	const message = new SpeechSynthesisUtterance();
	if (typeof options.rate === "number") message.rate = options.rate;
	if (typeof options.pitch === "number") message.pitch = options.pitch;
	if (typeof options.language === "string") message.lang = options.language;
	if (typeof options.volume === "number") message.volume = options.volume;
	if (options._voiceIndex != null) {
		const voices = await getVoices();
		const voice = voices[Math.min(voices.length - 1, Math.max(0, options._voiceIndex))];
		if (voice) message.voice = voice;
	}
	if (typeof options.voice === "string") {
		const voices = await getVoices();
		const voice =
			voices[
				Math.max(
					0,
					voices.findIndex((found) => found.voiceURI === options.voice),
				)
			];
		if (voice) message.voice = voice;
	}
	if (typeof options.onResume === "function") message.onresume = options.onResume as never;
	if (typeof options.onMark === "function") message.onmark = options.onMark as never;
	if (typeof options.onBoundary === "function") message.onboundary = options.onBoundary as never;
	if (typeof options.onStart === "function") message.onstart = options.onStart as never;
	if (typeof options.onDone === "function") message.onend = options.onDone as never;
	// A browser's pause is what Expo calls "stopped".
	if (typeof options.onStopped === "function") message.onpause = options.onStopped as never;
	if (typeof options.onError === "function") message.onerror = options.onError as never;
	message.text = text;
	synthesis()?.speak(message);
}

export async function getAvailableVoicesAsync(): Promise<Voice[]> {
	const voices = await getVoices();
	return voices.map(
		(voice): WebVoice => ({
			identifier: voice.voiceURI,
			quality: VoiceQuality.Default,
			isDefault: voice.default,
			language: voice.lang,
			localService: voice.localService,
			name: voice.name,
			voiceURI: voice.voiceURI,
		}),
	);
}

export async function isSpeakingAsync(): Promise<boolean> {
	return synthesis()?.speaking ?? false;
}

export async function stop(): Promise<void> {
	synthesis()?.cancel();
}

export async function pause(): Promise<void> {
	synthesis()?.pause();
}

export async function resume(): Promise<void> {
	synthesis()?.resume();
}
