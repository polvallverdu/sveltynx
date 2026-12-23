import {
	type AudioRecorder,
	createAudioRecorder,
	RecordingPresets,
	requestRecordingPermissionsAsync,
} from "@sveltynx/audio";
import { impactAsync } from "@sveltynx/haptics";
import { mayUse } from "./permission.ts";
import { recorder } from "./recorder.svelte.ts";

/** A voice note while it is spoken. Leaving the screen does not end it. */
class Voice {
	#sound = $state.raw<AudioRecorder>();

	get isOn(): boolean {
		return this.#sound !== undefined;
	}
	get seconds(): number {
		return this.#sound?.currentTime ?? 0;
	}

	async start(): Promise<void> {
		const isAllowed = await mayUse(
			requestRecordingPermissionsAsync,
			"Trails cannot hear you",
			"Allow the microphone to record voice notes.",
		);
		if (!isAllowed) return;
		const sound = createAudioRecorder(RecordingPresets.HIGH_QUALITY);
		await sound.prepareToRecordAsync();
		sound.record();
		this.#sound = sound;
		void impactAsync();
	}

	/** Puts the note on the map, at the place where the hiker is now. */
	async stop(): Promise<void> {
		const sound = this.#sound;
		if (!sound) return;
		this.#sound = undefined;
		const seconds = sound.currentTime;
		await sound.stop();
		if (sound.uri) await recorder.add("voice", sound.uri, seconds);
		sound.release();
		void impactAsync();
	}
}

export const voice = new Voice();
