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
	// Video.js's player and its controls, around the film while nativeControls is set.
	let controls = $state.raw();
	let skin = $state.raw();
	/** Whether the controls are loaded, or could not be. They are put on the page only once they are, as
	 * each part looks for the parts around it when it starts. */
	let loaded = $state();
	const home = $derived(!nativeControls || loaded === false ? box : skin);

	$effect(() => {
		if (!nativeControls || loaded !== undefined) return;
		Promise.all([
			import('@videojs/html/video/player'),
			import('@videojs/html/video/skin'),
			import('@videojs/html/i18n')
		]).then(
			() => (loaded = true),
			(error) => {
				console.warn('The video has the controls of the browser, as its own did not load:', error);
				loaded = false;
			}
		);
	});

	// The player's own <video> moves into the box, so it plays on when another view takes it.
	$effect(() => {
		const video = player?.video;
		const place = home;
		if (!place || !video) return;
		place.append(video);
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
			if (video.parentNode === place) video.remove();
		};
	});
	$effect(() => {
		const video = player?.video;
		if (!video) return;
		video.controls = nativeControls && loaded === false;
		video.style.objectFit = contentFit;
		video.disablePictureInPicture = !allowsPictureInPicture;
		if ('autoPictureInPicture' in video) video.autoPictureInPicture = startsPictureInPictureAutomatically;
	});

	let wasFullscreen = false;
	function fullscreenChanged() {
		// The controls make their own part of the box full screen.
		const is = !!box && !!document.fullscreenElement && box.contains(document.fullscreenElement);
		if (is === wasFullscreen) return;
		wasFullscreen = is;
		(is ? onfullscreenenter : onfullscreenexit)?.();
	}

	export async function enterFullscreen() {
		if (nativeControls && controls?.store?.requestFullscreen) await controls.store.requestFullscreen();
		else if (box?.requestFullscreen) await box.requestFullscreen();
		// An iPhone's browser makes only the film full screen.
		else player?.video?.webkitEnterFullscreen?.();
	}
	export async function exitFullscreen() {
		if (box?.contains(document.fullscreenElement)) await document.exitFullscreen();
		else player?.video?.webkitExitFullscreen?.();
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

<div bind:this={box} class={className} style="overflow: hidden; background: black; {style}">
	{#if nativeControls && loaded}
		<!-- It gives the controls the language of the page. -->
		<media-i18n style="display: contents">
			<video-player bind:this={controls} style="display: block; width: 100%; height: 100%">
				<video-skin
					bind:this={skin}
					style="display: block; width: 100%; height: 100%; --media-border-radius: 0; --media-border-color: transparent; --media-object-fit: {contentFit}"
				></video-skin>
			</video-player>
		</media-i18n>
	{/if}
</div>
