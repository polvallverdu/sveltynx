<script>
	import { device } from 'sveltynx/device';
	import Stack from './SwiftVStack.svelte';
	import { enterUi } from './ui-context.js';

	let { children, alignment = 'start', spacing, modifiers, class: className = '', style = '' } = $props();
	enterUi('column');
	const swift = { start: 'leading', center: 'center', end: 'trailing' };
	const flex = { start: 'flex-start', center: 'center', end: 'flex-end' };
</script>

{#if device.platform === 'ios'}
	<Stack alignment={swift[alignment]} {spacing} {modifiers}>{@render children?.()}</Stack>
{:else}
	<view
		class={className}
		style="display: flex; flex-direction: column; align-items: {flex[alignment]}; gap: {spacing ?? 8}px; {style}"
	>{@render children?.()}</view>
{/if}
