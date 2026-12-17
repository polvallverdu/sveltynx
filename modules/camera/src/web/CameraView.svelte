<script>
	import { untrack } from 'svelte';
	import { openCamera } from '../browser.js';
	import { BARCODE_TYPES } from '../types.js';

	let {
		facing = 'back',
		active = true,
		enableTorch = false,
		barcodeScannerSettings,
		onbarcodescanned,
		oncameraready,
		onmounterror,
		class: className = '',
		style = ''
	} = $props();

	let video = $state.raw();
	let camera = $state.raw();
	let isInSight = $state(true);

	// A new list with the same types is no reason to start again.
	const types = $derived(
		onbarcodescanned ? (barcodeScannerSettings?.barcodeTypes ?? BARCODE_TYPES).join(',') : ''
	);

	$effect(() => {
		if (!active || !isInSight || !video) return;
		const opened = openCamera(video, facing, {
			onready: () => oncameraready?.(),
			onerror: (message) => onmounterror?.({ message }),
			onscanned: (code) => onbarcodescanned?.(code)
		});
		camera = opened;
		return () => {
			camera = undefined;
			opened.close();
		};
	});
	$effect(() => {
		const wanted = types ? types.split(',') : [];
		const opened = camera;
		untrack(() => opened?.scan(wanted));
	});
	$effect(() => camera?.setTorch(enableTorch));
</script>

<svelte:document onvisibilitychange={() => (isInSight = document.visibilityState === 'visible')} />

<!-- svelte-ignore a11y_media_has_caption -->
<video
	bind:this={video}
	class={className}
	class:sveltynx-camera={true}
	class:sveltynx-camera-front={facing === 'front'}
	{style}
	autoplay
	muted
	playsinline
></video>

<style>
	/* No weight, so that the page's own classes win. */
	:where(.sveltynx-camera) {
		display: block;
		object-fit: cover;
		background-color: black;
	}
	/* A mirror, as people expect to see themselves. */
	:where(.sveltynx-camera-front) {
		transform: scaleX(-1);
	}
</style>
