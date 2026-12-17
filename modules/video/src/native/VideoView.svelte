<script>
	import { keyOf } from '../player.js';

	let {
		player,
		nativeControls = true,
		contentFit = 'contain',
		surfaceType = 'textureView',
		onfirstframerender,
		class: className = '',
		style = ''
	} = $props();

	const key = $derived(keyOf(player));
</script>

<!-- The kind of surface is fixed when the view is made, so each kind is an element of its own. -->
{#if surfaceType === 'surfaceView'}
	<native-video-surface
		player={key}
		native-controls={nativeControls}
		content-fit={contentFit}
		class={className}
		{style}
		onfirstframerender={() => onfirstframerender?.()}
	/>
{:else}
	<native-video
		player={key}
		native-controls={nativeControls}
		content-fit={contentFit}
		class={className}
		{style}
		onfirstframerender={() => onfirstframerender?.()}
	/>
{/if}
