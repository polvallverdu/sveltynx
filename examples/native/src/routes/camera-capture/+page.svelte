<script lang="ts">
	import * as Camera from '@sveltynx/camera';
	import { File } from '@sveltynx/file-system';
	import { createVideoPlayer } from '@sveltynx/video';
	import { device } from 'sveltynx/device';
	import { equal, fails } from '#lib/checks.ts';
	import Checks from '#lib/Checks.svelte';

	// Photos, films, zoom, focus, flash and the app's own frame processor (modules/lightness).
	let view: ReturnType<typeof Camera.CameraView> | undefined = $state();
	let mode = $state<Camera.CameraMode>('picture');
	let zoom = $state(0);
	let flash = $state<Camera.FlashMode>('off');
	let processor = $state<string | undefined>();
	let isShown = $state(false);
	let readies = 0;
	let frames: Record<string, unknown>[] = [];
	let failures: string[] = [];

	const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
	async function until(what: string, ready: () => boolean, ms = 8000) {
		for (const started = Date.now(); !ready(); await sleep(20)) {
			if (Date.now() - started > ms) throw new Error(`waited ${ms} ms for ${what}`);
		}
	}
	/** Shows the view with what the check wants, and waits for its picture. */
	async function open(wanted: Camera.CameraMode, name?: string) {
		if (isShown && mode === wanted && processor === name && !failures.length) return;
		// A browser takes both in any mode, so its camera does not start again.
		if (device.platform === 'web' && isShown && processor === name) {
			mode = wanted;
			return;
		}
		const before = readies;
		[mode, processor, failures, frames] = [wanted, name, [], []];
		isShown = true;
		await until('the camera', () => readies > before || failures.length > 0, 10000);
		if (failures.length && !name) throw new Error(failures[0]);
	}

	/** A JPEG's own size, from its frame header. */
	function sizeOf(bytes: Uint8Array): { width: number; height: number } {
		equal([bytes[0], bytes[1]], [0xff, 0xd8]);
		for (let at = 2; at < bytes.length; ) {
			const marker = bytes[at + 1];
			const length = (bytes[at + 2] << 8) | bytes[at + 3];
			if (marker >= 0xc0 && marker <= 0xc3) {
				return { height: (bytes[at + 5] << 8) | bytes[at + 6], width: (bytes[at + 7] << 8) | bytes[at + 8] };
			}
			at += 2 + length;
		}
		throw new Error('the JPEG has no size');
	}

	const checks = {
		'may use the camera': async () => {
			const { granted } = await Camera.requestCameraPermissionsAsync();
			equal(granted, true);
		},
		'takes a photo that stands as the phone, with its size': async () => {
			await open('picture');
			const photo = await view!.takePictureAsync({ quality: 0.8 });
			equal(photo.format, 'jpg');
			if (device.platform === 'web') {
				if (!photo.uri.startsWith('data:image/jpeg')) throw new Error(photo.uri.slice(0, 30));
				return;
			}
			const bytes = await new File(photo.uri).bytes();
			equal(sizeOf(bytes), { width: photo.width, height: photo.height });
			// The phone stands, so the photo does too.
			if (!(photo.height > photo.width)) throw new Error(`it is ${photo.width} × ${photo.height}`);
			console.info(`CHECK NOTE camera-capture: ${photo.width} × ${photo.height}, ${bytes.length} bytes, ${photo.uri}`);
		},
		'a photo can be made smaller': async () => {
			await open('picture');
			const photo = await view!.takePictureAsync({ maxSize: 320 });
			equal(Math.max(photo.width, photo.height), 320);
			if (device.platform === 'web') return;
			equal(sizeOf(await new File(photo.uri).bytes()), { width: photo.width, height: photo.height });
		},
		'zoom, focus and the flash do not stop it': async () => {
			zoom = 0.5;
			flash = 'on';
			await sleep(300);
			const focused = await view!.focusAsync({ x: 50, y: 50 });
			equal(typeof focused, 'boolean');
			const photo = await view!.takePictureAsync({ quality: 0.5, base64: true });
			if (!photo.base64?.startsWith('/9j/')) throw new Error('no JPEG in base64');
			[zoom, flash] = [0, 'off'];
		},
		'a photo needs the picture mode': async () => {
			await open('video');
			if (device.platform === 'web') return;
			await fails(() => view!.takePictureAsync(), /video/);
		},
		'records a film that plays, and stops at its limit': async () => {
			await open('video');
			const { uri } = await view!.recordAsync({ maxDuration: 2 });
			const player = createVideoPlayer(uri);
			try {
				await until('the film', () => player.status === 'readyToPlay' || player.status === 'error');
				equal(player.error, null);
				if (Math.abs(player.duration - 2) > 0.5) throw new Error(`it is ${player.duration} s`);
			} finally {
				player.release();
			}
		},
		'stops recording when asked': async () => {
			const recording = view!.recordAsync();
			await sleep(1500);
			await view!.stopRecording();
			const { uri } = await recording;
			const player = createVideoPlayer(uri);
			try {
				await until('the film', () => player.status === 'readyToPlay' || player.status === 'error');
				if (!(player.duration > 0.8 && player.duration < 2.5)) throw new Error(`it is ${player.duration} s`);
			} finally {
				player.release();
			}
		},
		"the app's own frame processor tells how bright the picture is": async () => {
			if (device.platform === 'web') return;
			await open('picture', 'lightness');
			await until('two results', () => frames.length >= 2, 5000);
			const [first] = frames as { lightness: number; width: number }[];
			if (!(first.lightness > 0 && first.lightness < 255 && first.width > 0)) {
				throw new Error(JSON.stringify(first));
			}
			console.info(`CHECK NOTE camera-capture: lightness ${JSON.stringify(first)}`);
		},
		'a frame processor that is not there fails with its name': async () => {
			if (device.platform === 'web') return;
			await open('picture', 'nothing');
			await until('the error', () => failures.length > 0);
			if (!/nothing/.test(failures[0])) throw new Error(failures[0]);
			processor = undefined;
		}
	};
</script>

<Checks title="camera-capture" {checks}>
	{#if isShown}
		<Camera.CameraView
			bind:this={view}
			class="h-80 w-full"
			{mode}
			{zoom}
			{flash}
			mute
			frameProcessor={processor}
			onframeresult={(result) => frames.push(result)}
			oncameraready={() => readies++}
			onmounterror={({ message }) => failures.push(message)}
		/>
	{/if}
</Checks>
