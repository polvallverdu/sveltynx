<script>
	import { fluentColors } from './winui-palette.svelte.js';
	import { requireWinUI } from './winui-context.js';

	// Expander: WinUI's header and chevron. What is inside shows below it, drawn by the page.
	let { children, label, expanded = $bindable(false), onChange, disabled = false, class: className = '', style = '' } = $props();
	requireWinUI('Expander');
	const colors = $derived(fluentColors());

	function set(next) {
		expanded = next;
		onChange?.(next);
	}
</script>

<view class={className} style="display: flex; flex-direction: column; align-self: stretch; {style}">
	<native-winui-expander
		{label}
		{expanded}
		{disabled}
		style="align-self: stretch; height: 48px"
		onchange={(event) => set(event.detail.value)}
	/>
	{#if expanded}
		<view
			style="display: flex; flex-direction: column; gap: 8px; padding: 16px; margin-top: -1px; background-color: {colors.card}; border: 1px solid {colors.cardBorder}; border-top-width: 0; border-radius: 0 0 4px 4px"
		>
			{@render children?.()}
		</view>
	{/if}
</view>
