<script>
	let {
		player,
		nativeControls = true,
		contentFit = 'contain',
		surfaceType: _surfaceType,
		onfirstframerender,
		class: className = '',
		style = ''
	} = $props();

	let box = $state.raw();

	// The player's own <video> moves into the box, so it plays on when another view takes it.
	$effect(() => {
		const video = player?.video;
		if (!box || !video) return;
		box.append(video);
		const shown = () => onfirstframerender?.();
		video.addEventListener('loadeddata', shown);
		if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) shown();
		return () => {
			video.removeEventListener('loadeddata', shown);
			if (video.parentNode === box) video.remove();
		};
	});
	$effect(() => {
		const video = player?.video;
		if (!video) return;
		video.controls = nativeControls;
		video.style.objectFit = contentFit;
	});
</script>

<div bind:this={box} class={className} style="overflow: hidden; background: black; {style}"></div>
