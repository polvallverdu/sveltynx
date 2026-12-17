<script>
	import { device } from 'sveltynx/device';
	import { isGlass } from './controls.svelte.js';
	import ComposeHost from './ComposeHost.svelte';
	import SwiftHost from './SwiftHost.svelte';
	import { enterUi } from './ui-context.js';

	let { children, matchContents = false, colorScheme, modifiers, class: className = '', style = '' } = $props();
	enterUi('column');
	const hug = $derived(matchContents === true || matchContents?.horizontal ? 'align-self: flex-start;' : '');
</script>

{#if device.platform === 'ios'}
	<SwiftHost {matchContents} {colorScheme} {modifiers} class={className} {style}>{@render children?.()}</SwiftHost>
{:else if device.platform === 'android' && !isGlass()}
	<ComposeHost {matchContents} {colorScheme} class={className} {style}>{@render children?.()}</ComposeHost>
{:else}
	<view class={className} style="display: flex; flex-direction: column; {hug} {style}">{@render children?.()}</view>
{/if}
