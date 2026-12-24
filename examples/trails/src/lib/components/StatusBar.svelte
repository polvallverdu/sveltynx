<!--
Lies behind the phone's clock, which can then be read over a map and over what scrolls under it. It
fades out along the buttons of the bar. Its parent is `relative`. A website has no clock there.
-->
<script lang="ts">
	import { View } from '@sveltynx/kit/components';
	import { device, theme } from 'sveltynx/device';
	import tokens from '../../theme.json';

	const page = $derived(tokens[theme.current].background);
	/** The page's color, with this much of it in hexadecimal. */
	const fade = $derived(`linear-gradient(to bottom, ${page}f5 0%, ${page}e6 35%, ${page}80 65%, ${page}00 100%)`);
</script>

{#if device.platform !== 'web'}
	<View
		class="absolute left-0 right-0 top-0 z-10"
		user-interaction-enabled={false}
		style="height: {device.safeArea.top + 64}px; background-image: {fade}"
	/>
{/if}
