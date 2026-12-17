<script>
	import { device } from 'sveltynx/device';
	import { isGlass } from './controls.svelte.js';
	import Column from './ComposeColumn.svelte';
	import Stack from './SwiftVStack.svelte';
	import { enterUi } from './ui-context.js';

	let { children, alignment = 'start', spacing, modifiers, class: className = '', style = '' } = $props();
	enterUi('column');
	const swift = { start: 'leading', center: 'center', end: 'trailing' };
	const flex = { start: 'flex-start', center: 'center', end: 'flex-end' };
</script>

{#if device.platform === 'ios'}
	<Stack alignment={swift[alignment]} {spacing} {modifiers}>{@render children?.()}</Stack>
{:else if device.platform === 'android' && !isGlass()}
	<Column horizontalAlignment={alignment} verticalArrangement={{ spacedBy: spacing ?? 8 }}>{@render children?.()}</Column>
{:else}
	<view
		class={className}
		style="display: flex; flex-direction: column; align-items: {flex[alignment]}; gap: {spacing ?? 8}px; {style}"
	>{@render children?.()}</view>
{/if}
