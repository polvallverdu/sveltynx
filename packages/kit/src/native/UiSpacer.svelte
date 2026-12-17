<script>
	import { device } from 'sveltynx/device';
	import { isGlass } from './controls.svelte.js';
	import ComposeSpacer from './ComposeSpacer.svelte';
	import { height, weight, width } from '../jetpack-compose-modifiers.js';
	import Spacer from './SwiftSpacer.svelte';
	import { fixedSize } from '../swift-ui-modifiers.js';
	import { axis } from './ui-context.js';

	// `flexible` takes all the room that is left. `size` is its length, or its least one.
	let { flexible = false, size, modifiers } = $props();
	const along = axis() === 'row' ? 'width' : 'height';
</script>

{#if device.platform === 'ios'}
	<Spacer minLength={size} modifiers={[!flexible && fixedSize(), modifiers]} />
{:else if device.platform === 'android' && !isGlass()}
	<ComposeSpacer modifiers={[flexible && weight(1), size !== undefined && (along === 'width' ? width(size) : height(size))]} />
{:else}
	<view style="flex-grow: {flexible ? 1 : 0}; flex-shrink: 0; {flexible ? 'min-' : ''}{along}: {size ?? 0}px"></view>
{/if}
