<script>
	import { device } from 'sveltynx/device';
	import { isGlass } from './controls.svelte.js';
	import Row from './ComposeRow.svelte';
	import Stack from './SwiftHStack.svelte';
	import { enterUi } from './ui-context.js';

	let { children, alignment = 'start', spacing, modifiers, class: className = '', style = '' } = $props();
	enterUi('row');
	const swift = { start: 'top', center: 'center', end: 'bottom' };
	const flex = { start: 'flex-start', center: 'center', end: 'flex-end' };
</script>

{#if device.platform === 'ios'}
	<Stack alignment={swift[alignment]} {spacing} {modifiers}>{@render children?.()}</Stack>
{:else if device.platform === 'android' && !isGlass()}
	<Row
		verticalAlignment={{ start: 'top', center: 'center', end: 'bottom' }[alignment]}
		horizontalArrangement={{ spacedBy: spacing ?? 8 }}
	>{@render children?.()}</Row>
{:else}
	<view
		class={className}
		style="display: flex; flex-direction: row; align-self: stretch; align-items: {flex[alignment]}; gap: {spacing ?? 8}px; {style}"
	>{@render children?.()}</view>
{/if}
