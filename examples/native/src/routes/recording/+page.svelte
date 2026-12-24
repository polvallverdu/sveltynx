<script lang="ts">
	import {
		type AudioRecorder,
		createAudioPlayer,
		createAudioRecorder,
		getRecordingPermissionsAsync,
		RecordingPresets,
		requestRecordingPermissionsAsync
	} from '@sveltynx/audio';
	import { equal, fails } from '#lib/checks.ts';
	import { Button, Text } from '@sveltynx/kit/components';
	import Checks from '#lib/Checks.svelte';
	import { device } from 'sveltynx/device';

	const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
	async function until(what: string, ready: () => boolean, ms = 5000) {
		for (const started = Date.now(); !ready(); await sleep(20)) {
			if (Date.now() - started > ms) throw new Error(`waited ${ms} ms for ${what}`);
		}
	}
	const near = (found: number, wanted: number, by: number) => {
		if (Math.abs(found - wanted) > by) throw new Error(`found ${found}, wanted ${wanted} ± ${by}`);
	};
	const options = { ...RecordingPresets.HIGH_QUALITY, isMeteringEnabled: true };
	let shown: AudioRecorder | undefined = $state();

	const checks = {
		'the permission': async () => {
			const known = await getRecordingPermissionsAsync();
			// The checks run with the permission given, by adb on Android and by a flag in the browser.
			const asked = known.granted ? known : await requestRecordingPermissionsAsync();
			equal(asked.granted, true);
		},
		'records two seconds into a file': async () => {
			const recorder = createAudioRecorder(options);
			const told: (string | null)[] = [];
			recorder.addListener('recordingStatusUpdate', ({ url, isFinished }) => {
				if (isFinished) told.push(url);
			});
			await recorder.prepareToRecordAsync();
			equal(recorder.getStatus().canRecord, true);
			recorder.recordForDuration(2);
			await until('recording', () => recorder.isRecording);
			await until('the end', () => !recorder.isRecording && recorder.uri !== null, 4000);
			near(recorder.currentTime, 2, 0.3);
			equal(told, [recorder.uri]);
			const player = createAudioPlayer(recorder.uri);
			await until('loading the file', () => player.isLoaded, 3000);
			// Chrome writes WebM without its length.
			if (device.platform !== 'web') near(player.duration, 2, 0.3);
			player.remove();
			recorder.release();
		},
		'tells the level, at most 20 times a second': async () => {
			const recorder = createAudioRecorder(options);
			const levels: number[] = [];
			const stop = $effect.root(() => {
				$effect(() => {
					if (recorder.isRecording && recorder.metering !== undefined) levels.push(recorder.metering);
				});
			});
			await recorder.prepareToRecordAsync();
			recorder.record();
			await sleep(1000);
			await recorder.stop();
			stop();
			if (levels.length < 5 || levels.length > 21) throw new Error(`${levels.length} levels in a second`);
			if (levels.some((level) => level < -160 || level > 0)) throw new Error(`levels ${levels}`);
			// The emulator's and the browser's microphones hear something, so it is not all silence.
			if (levels.every((level) => level === -160)) throw new Error('only silence');
			console.info(`CHECK NOTE recording: ${levels.length} levels in a second, from ${Math.min(...levels).toFixed(0)} to ${Math.max(...levels).toFixed(0)} dB`);
			recorder.release();
		},
		'a pause stops the time': async () => {
			const recorder = createAudioRecorder(options);
			await recorder.prepareToRecordAsync();
			recorder.record();
			await sleep(500);
			recorder.pause();
			equal(recorder.isRecording, false);
			const paused = recorder.currentTime;
			await sleep(400);
			near(recorder.currentTime, paused, 0.05);
			recorder.record();
			await sleep(300);
			await recorder.stop();
			near(recorder.currentTime, 0.8, 0.25);
			recorder.release();
		},
		'stopped before it starts, there is no file': async () => {
			const recorder = createAudioRecorder(options);
			await recorder.prepareToRecordAsync();
			await recorder.stop();
			equal([recorder.uri, recorder.isRecording], [null, false]);
			recorder.release();
		},
		'a released recorder says so': async () => {
			const recorder = createAudioRecorder();
			recorder.release();
			await fails(() => recorder.record(), /released/);
		}
	};

	async function toggle() {
		if (shown?.isRecording) return shown.stop();
		shown?.release();
		shown = createAudioRecorder(options);
		await shown.prepareToRecordAsync();
		shown.record();
	}
</script>

<Checks title="recording" {checks}>
	<Button variant="outline" ontap={toggle}>{shown?.isRecording ? 'Stop' : 'Record'}</Button>
	{#if shown}<Text>{shown.currentTime.toFixed(1)} s, {shown.metering?.toFixed(0) ?? '–'} dB</Text>{/if}
</Checks>
