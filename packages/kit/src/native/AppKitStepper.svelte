<script>
	import { requireAppKit } from './appkit-context.js';
	import { macColors } from './appkit-palette.svelte.js';

	// NSStepper, with its label and value beside it as SwiftUI's Stepper shows them on the Mac.
	let {
		value = $bindable(0),
		onChange,
		min = 0,
		max = 100,
		step = 1,
		label = '',
		showsValue = true,
		disabled = false,
		class: className = '',
		style = ''
	} = $props();
	requireAppKit('Stepper');
	const colors = $derived(macColors());

	function set(next) {
		value = next;
		onChange?.(next);
	}
</script>

<view class={className} style="display: flex; flex-direction: row; align-items: center; gap: 6px; {style}">
	{#if label}<text style="flex: 1; font-size: 13px; color: {colors.label}">{label}</text>{/if}
	{#if showsValue}<text style="font-size: 13px; color: {colors.label}">{value}</text>{/if}
	<native-appkit-stepper
		{value}
		{min}
		{max}
		{step}
		{label}
		{disabled}
		style="width: 19px; height: 28px; flex-shrink: 0"
		onchange={(event) => set(event.detail.value)}
	/>
</view>
