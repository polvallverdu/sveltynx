<script>
	import GlassPressable from './GlassPressable.svelte';
	import { glass } from './controls.svelte.js';
	import { axis } from './ui-context.js';

	let { children, label, variant = 'filled', disabled = false, onPress, class: className = '', style = '' } = $props();
	const look = $derived(glass());
	// In a column it is as wide as its words. In a row, the row places it.
	const own = axis() === 'row' ? '' : 'align-self: flex-start;';
</script>

{#if variant === 'text'}
	<view
		role="button"
		aria-label={label}
		class={className}
		style="{own} height: 44px; padding: 0 12px; display: flex; flex-direction: row; align-items: center; {disabled ? 'opacity: 0.45;' : ''} {style}"
		ontap={() => !disabled && onPress?.()}
	>
		{#if children}{@render children()}{:else}<text style="font-size: 17px; color: {look.accent}">{label}</text>{/if}
	</view>
{:else}
	<GlassPressable
		{label}
		{disabled}
		{onPress}
		prominent={variant === 'filled'}
		class={className}
		style="{own} height: 48px; padding: 0 20px; border-radius: 24px; {style}"
	>
		{#if children}{@render children()}{:else}
			<text style="font-size: 17px; font-weight: 500; color: {variant === 'filled' ? '#ffffff' : look.text}">{label}</text>
		{/if}
	</GlassPressable>
{/if}
