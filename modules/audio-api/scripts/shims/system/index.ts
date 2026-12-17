// Sveltynx's stand-in for react-native-audio-api's AudioManager: only what its Web Audio classes use.
import { deviceSampleRate } from "../../bridge.js";

const AudioManager = {
	getDevicePreferredSampleRate: deviceSampleRate,
};

export default AudioManager;

/** The lock screen's events. Sveltynx shows Web Audio there through @sveltynx/audio's players, not here. */
// biome-ignore lint/complexity/noBannedTypes: the same shape as upstream's empty map of events
export type NotificationEvents = {};
