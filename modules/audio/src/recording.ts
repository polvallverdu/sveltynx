import type { RecordingOptions } from "./types.js";

/** `ios.outputFormat`: the format codes of Apple's Core Audio. */
export const IOSOutputFormat = {
	LINEARPCM: "lpcm",
	MPEG4AAC: "aac ",
	APPLELOSSLESS: "alac",
	MPEG4AAC_HE: "aach",
	MPEG4AAC_ELD: "aace",
	ULAW: "ulaw",
	ALAW: "alaw",
	AMR: "samr",
	AMR_WB: "sawb",
	ILBC: "ilbc",
} as const;

/** `ios.audioQuality`. */
export const AudioQuality = { MIN: 0, LOW: 0x20, MEDIUM: 0x40, HIGH: 0x60, MAX: 0x7f } as const;

const HIGH_QUALITY: RecordingOptions = {
	extension: ".m4a",
	sampleRate: 44100,
	numberOfChannels: 2,
	bitRate: 128000,
	android: { outputFormat: "mpeg4", audioEncoder: "aac" },
	ios: {
		outputFormat: IOSOutputFormat.MPEG4AAC,
		audioQuality: AudioQuality.MAX,
		linearPCMBitDepth: 16,
		linearPCMIsBigEndian: false,
		linearPCMIsFloat: false,
	},
	web: { mimeType: "audio/webm", bitsPerSecond: 128000 },
};

const LOW_QUALITY: RecordingOptions = {
	extension: ".m4a",
	sampleRate: 44100,
	numberOfChannels: 2,
	bitRate: 64000,
	android: { extension: ".3gp", outputFormat: "3gp", audioEncoder: "amr_nb" },
	ios: {
		audioQuality: AudioQuality.MIN,
		outputFormat: IOSOutputFormat.MPEG4AAC,
		linearPCMBitDepth: 16,
		linearPCMIsBigEndian: false,
		linearPCMIsFloat: false,
	},
	web: { mimeType: "audio/webm", bitsPerSecond: 128000 },
};

/** Expo's two sets of options. */
export const RecordingPresets = { HIGH_QUALITY, LOW_QUALITY } as const;

/** What one platform takes from the options. */
export function optionsFor(
	options: Partial<RecordingOptions>,
	platform: "android" | "ios",
): Record<string, string | number | boolean> {
	const own = { ...RecordingPresets.HIGH_QUALITY[platform], ...options[platform] };
	const values: Record<string, string | number | boolean | undefined> = {
		extension: options.extension ?? RecordingPresets.HIGH_QUALITY.extension,
		sampleRate: options.sampleRate ?? RecordingPresets.HIGH_QUALITY.sampleRate,
		numberOfChannels: options.numberOfChannels ?? RecordingPresets.HIGH_QUALITY.numberOfChannels,
		bitRate: options.bitRate ?? RecordingPresets.HIGH_QUALITY.bitRate,
		isMeteringEnabled: options.isMeteringEnabled ?? false,
		...own,
	};
	return Object.fromEntries(
		Object.entries(values).filter(
			(entry): entry is [string, string | number | boolean] => entry[1] !== undefined,
		),
	);
}
