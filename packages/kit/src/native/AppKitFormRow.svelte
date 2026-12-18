<script>
	import { macColors } from './appkit-palette.svelte.js';

	// One row of a `Section`: the label on the left, the control on the trailing edge.
	let { children, label = '', last = false, class: className = '', style = '' } = $props();
	const colors = $derived(macColors());
</script>

<view
	class={className}
	style="display: flex; flex-direction: row; align-items: center; gap: 12px; min-height: 36px; padding: 6px 0; {last ? '' : `border-bottom: 0.5px solid ${colors.separator};`} {style}"
>
	{#if label}<text style="flex: 1; font-size: 13px; color: {colors.label}">{label}</text>{/if}
	{@render children?.()}
</view>
