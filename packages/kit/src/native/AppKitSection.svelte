<script>
	import { macColors } from './appkit-palette.svelte.js';

	// A rounded group of a `Form`, with an optional header and footer. Each child is a row, and rows
	// are divided by hairlines.
	let { children, title = '', footer = '', class: className = '', style = '' } = $props();
	const colors = $derived(macColors());
</script>

<view class={className} style="display: flex; flex-direction: column; gap: 6px; align-self: stretch; {style}">
	{#if title}<text style="font-size: 13px; font-weight: 600; color: {colors.label}; padding: 0 10px">{title}</text>{/if}
	<view
		class="appkit-section-rows"
		style="display: flex; flex-direction: column; padding: 4px 10px; border-radius: 8px; background-color: {colors.group}; border: 0.5px solid {colors.groupBorder}"
	>
		{@render children?.()}
	</view>
	{#if footer}<text style="font-size: 11px; color: {colors.secondary}; padding: 0 10px">{footer}</text>{/if}
</view>
