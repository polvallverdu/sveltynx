<script>
	import { device } from 'sveltynx/device';
	import { elementId, NativeError, nativeModule } from 'sveltynx/module';
	import { keyOf } from '../player.js';

	let {
		player,
		nativeControls = true,
		contentFit = 'contain',
		surfaceType = 'textureView',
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

	const key = $derived(keyOf(player));
	let element = $state.raw();

	const video = nativeModule('Video');
	const run = async (method) => {
		if (!element) throw new Error('The view is not on the page yet');
		if (device.hasDesktopElement('native-video')) {
			if (method.endsWith('PictureInPicture')) {
				throw new NativeError('ERR_PIP_UNSUPPORTED', 'Use the macOS video controls to start or stop picture in picture');
			}
			await element.invoke(method);
		} else await video.callAsync(method, elementId(element));
	};
	export const enterFullscreen = () => run('enterFullscreen');
	export const exitFullscreen = () => run('exitFullscreen');
	export const startPictureInPicture = () => run('startPictureInPicture');
	export const stopPictureInPicture = () => run('stopPictureInPicture');
</script>

<!-- The kind of surface is fixed when the view is made, so each kind is an element of its own. -->
{#if surfaceType === 'surfaceView'}
	<native-video-surface
		bind:this={element}
		player={key}
		native-controls={nativeControls}
		content-fit={contentFit}
		allows-picture-in-picture={allowsPictureInPicture}
		starts-picture-in-picture-automatically={startsPictureInPictureAutomatically}
		class={className}
		{style}
		onfirstframerender={() => onfirstframerender?.()}
		onfullscreenenter={() => onfullscreenenter?.()}
		onfullscreenexit={() => onfullscreenexit?.()}
		onpictureinpicturestart={() => onpictureinpicturestart?.()}
		onpictureinpicturestop={() => onpictureinpicturestop?.()}
	/>
{:else}
	<native-video
		bind:this={element}
		player={key}
		native-controls={nativeControls}
		content-fit={contentFit}
		allows-picture-in-picture={allowsPictureInPicture}
		starts-picture-in-picture-automatically={startsPictureInPictureAutomatically}
		class={className}
		{style}
		onfirstframerender={() => onfirstframerender?.()}
		onfullscreenenter={() => onfullscreenenter?.()}
		onfullscreenexit={() => onfullscreenexit?.()}
		onpictureinpicturestart={() => onpictureinpicturestart?.()}
		onpictureinpicturestop={() => onpictureinpicturestop?.()}
	/>
{/if}
