import { expect, test } from "bun:test";
import { Recorder, type RecorderBackend } from "../src/recorder.js";
import { optionsFor, RecordingPresets } from "../src/recording.js";
import type { RecorderState, RecordingStatus } from "../src/types.js";

function fake() {
	const state: RecorderState = {
		canRecord: false,
		isRecording: false,
		durationMillis: 0,
		url: null,
	};
	const sent: unknown[][] = [];
	const listeners = new Set<(status: RecordingStatus) => void>();
	const backend: RecorderBackend = {
		status: () => ({ ...state }),
		watch: () => () => {},
		onRecording(listener) {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
		prepare: async (options) => {
			sent.push(["prepare", options]);
			state.canRecord = true;
		},
		record: (seconds) => {
			sent.push(["record", seconds]);
			state.isRecording = true;
		},
		pause: () => {
			sent.push(["pause"]);
			state.isRecording = false;
		},
		stop: async () => {
			state.isRecording = false;
			state.durationMillis = 2000;
			state.url = "file:///a.m4a";
			for (const listener of listeners) {
				listener({ id: "r1", isFinished: true, hasError: false, error: null, url: state.url });
			}
			return { ...state };
		},
		release: () => sent.push(["release"]),
	};
	return { backend, sent };
}

test("a recorder records, stops and tells where the file is", async () => {
	const { backend, sent } = fake();
	const recorder = new Recorder("r1", backend);
	const told: RecordingStatus[] = [];
	recorder.addListener("recordingStatusUpdate", (status) => told.push(status));
	await recorder.prepareToRecordAsync();
	recorder.record();
	expect(recorder.isRecording).toBe(true);
	recorder.pause();
	expect(recorder.isRecording).toBe(false);
	recorder.recordForDuration(-1);
	await recorder.stop();
	expect(recorder.uri).toBe("file:///a.m4a");
	expect(recorder.currentTime).toBe(2);
	expect(told[0]?.isFinished).toBe(true);
	expect(sent).toContainEqual(["record", 0]);
	recorder.release();
	recorder.release();
	expect(sent.filter(([name]) => name === "release")).toHaveLength(1);
	expect(() => recorder.record()).toThrow("released");
});

test("a platform takes its own options over the shared ones", () => {
	const options = optionsFor(
		{ sampleRate: 22050, android: { outputFormat: "3gp", audioEncoder: "amr_nb" } },
		"android",
	);
	expect(options).toMatchObject({
		sampleRate: 22050,
		outputFormat: "3gp",
		audioEncoder: "amr_nb",
		extension: ".m4a",
	});
	const low = optionsFor(RecordingPresets.LOW_QUALITY, "android");
	expect(low.extension).toBe(".3gp");
	const ios = optionsFor({}, "ios");
	expect(ios).toMatchObject({ outputFormat: "aac ", audioQuality: 127, bitRate: 128000 });
});
