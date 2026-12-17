<script>
	import { device } from 'sveltynx/device';
	import SwiftHost from './SwiftHost.svelte';
	import { enterUi } from './ui-context.js';

	let { children, matchContents = false, colorScheme, modifiers, class: className = '', style = '' } = $props();
	enterUi('column');
	const hug = $derived(matchContents === true || matchContents?.horizontal ? 'align-self: flex-start;' : '');
</script>

{#if device.platform === 'ios'}
	<SwiftHost {matchContents} {colorScheme} {modifiers} class={className} {style}>{@render children?.()}</SwiftHost>
{:else}
	<view class={className} style="display: flex; flex-direction: column; {hug} {style}">{@render children?.()}</view>
{/if}
