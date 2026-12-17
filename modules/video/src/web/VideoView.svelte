<script>
	let {
		player,
		nativeControls = true,
		contentFit = 'contain',
		surfaceType: _surfaceType,
		allowsPictureInPicture = true,
		startsPictureInPictureAutomatically = false,
		onfirstframerender,
		onfullscreenenter,
		onfullscreenexit,
		onpictureinpicturestart,
		onpictureinpicturestop,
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
		const entered = () => onpictureinpicturestart?.();
		const left = () => onpictureinpicturestop?.();
		video.addEventListener('loadeddata', shown);
		video.addEventListener('enterpictureinpicture', entered);
		video.addEventListener('leavepictureinpicture', left);
		if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) shown();
		return () => {
			video.removeEventListener('loadeddata', shown);
			video.removeEventListener('enterpictureinpicture', entered);
			video.removeEventListener('leavepictureinpicture', left);
			if (video.parentNode === box) video.remove();
		};
	});
	$effect(() => {
		const video = player?.video;
		if (!video) return;
		video.controls = nativeControls;
		video.style.objectFit = contentFit;
		video.disablePictureInPicture = !allowsPictureInPicture;
		if ('autoPictureInPicture' in video) video.autoPictureInPicture = startsPictureInPictureAutomatically;
	});

	let wasFullscreen = false;
	function fullscreenChanged() {
		const is = !!box && document.fullscreenElement === box;
		if (is === wasFullscreen) return;
		wasFullscreen = is;
		(is ? onfullscreenenter : onfullscreenexit)?.();
	}

	export async function enterFullscreen() {
		await box?.requestFullscreen();
	}
	export async function exitFullscreen() {
		if (document.fullscreenElement === box) await document.exitFullscreen();
	}
	export async function startPictureInPicture() {
		if (!document.pictureInPictureEnabled) {
			throw Object.assign(new Error('This browser has no picture in picture'), { code: 'ERR_PIP_UNSUPPORTED' });
		}
		await player?.video?.requestPictureInPicture();
	}
	export async function stopPictureInPicture() {
		if (document.pictureInPictureElement) await document.exitPictureInPicture();
	}
</script>

<svelte:document onfullscreenchange={fullscreenChanged} />

<div bind:this={box} class={className} style="overflow: hidden; background: black; {style}"></div>
