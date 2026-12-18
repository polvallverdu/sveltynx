export type NativeBoundaryEvent = { charIndex: number; charLength: number };

export type NativeBoundaryEventCallback = (event: NativeBoundaryEvent) => void;

/** What a browser calls with: its own event. */
export type SpeechEventCallback = (this: unknown, event: unknown) => unknown;

export type SpeechOptions = {
	/** A language tag such as `en-US`. */
	language?: string;
	/** From 0 to 2. Its default is 1. */
	pitch?: number;
	/** From 0 to 2 on iOS, and 1 is a bit fast there. On Android 1 is normal. */
	rate?: number;
	/** Only on iOS. */
	useApplicationAudioSession?: boolean;
	onStart?: () => unknown;
	/** Called when `stop` or a new text cuts it off. */
	onStopped?: () => unknown;
	onDone?: () => unknown;
	onError?: (error: Error) => unknown;
	/** From 0 to 1. */
	volume?: number;
	/** The `identifier` of one of the voices. */
	voice?: string;
	/** Only on the web. */
	_voiceIndex?: number;
	/** Where the speech is now, in the text. Available on the web, iOS, macOS, and Android 8 and later. */
	onBoundary?: NativeBoundaryEventCallback | SpeechEventCallback | null;
	/** Only on the web. */
	onMark?: SpeechEventCallback | null;
	/** Only on the web. */
	onPause?: SpeechEventCallback | null;
	/** Only on the web. */
	onResume?: SpeechEventCallback | null;
};

export enum VoiceQuality {
	Default = "Default",
	Enhanced = "Enhanced",
}

export type Voice = {
	identifier: string;
	name: string;
	quality: VoiceQuality;
	language: string;
};

/** What a browser tells about a voice. */
export type WebVoice = Voice & {
	isDefault: boolean;
	localService: boolean;
	name: string;
	voiceURI: string;
};
