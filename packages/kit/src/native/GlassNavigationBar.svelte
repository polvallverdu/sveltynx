<script>
	import GlassPopup from './GlassPopup.svelte';
	import GlassPressable from './GlassPressable.svelte';
	import Icon from './Icon.svelte';
	import { glass } from './controls.svelte.js';

	// iOS's bar, drawn here: the title in the middle, round buttons of glass, and the page fading
	// out behind them as it scrolls under.
	let { title = '', onBack, items = [], leadingItems = [], class: className = '' } = $props();
	const look = $derived(glass());
	const back = 'M15 5l-7 7 7 7';
	let open = $state();

	function press(item, event) {
		if (item.menu) open = { items: item.menu, at: { x: event.detail?.x ?? 400, y: event.detail?.y ?? 80 } };
		else item.onPress?.();
	}
</script>

<!-- The page starts under the bar, and scrolls behind it. -->
<view style="height: 52px; margin-top: var(--safe-top); flex-shrink: 0"></view>
<view
	class={className}
	style="position: fixed; top: 0; left: 0; right: 0; z-index: 40; padding-top: var(--safe-top); padding-bottom: 30px; background-image: linear-gradient(to bottom, {look.page(0.98)} 0%, {look.page(0.94)} 60%, {look.page(0)} 100%)"
>
	<view style="height: 52px; padding: 0 16px; display: flex; flex-direction: row; align-items: center">
		<view style="flex: 1; display: flex; flex-direction: row; align-items: center; gap: 10px">
			{#if onBack}{@render round({ label: 'Back', icon: back, onPress: onBack })}{/if}
			{#each leadingItems as item (item.label)}{@render round(item)}{/each}
		</view>
		<text role="heading" aria-level="1" text-maxline="1" style="overflow: hidden; text-overflow: ellipsis; font-size: 17px; font-weight: 600; color: {look.text}">{title}</text>
		<view style="flex: 1; display: flex; flex-direction: row; align-items: center; justify-content: flex-end; gap: 10px">
			{#each items as item (item.label)}{@render round(item)}{/each}
		</view>
	</view>
</view>
{#if open}<GlassPopup items={open.items} at={open.at} onClose={() => (open = undefined)} />{/if}

{#snippet round(item)}
	<GlassPressable
		label={item.label}
		disabled={item.disabled}
		grow={1.14}
		onPress={(event) => press(item, event)}
		style="height: 44px; min-width: 44px; border-radius: 22px; {item.icon ? '' : 'padding: 0 14px;'}"
	>
		{#if item.icon}
			<Icon path={item.icon} size={22} style="color: {look.text}" />
		{:else}
			<text style="font-size: 17px; color: {look.text}">{item.label}</text>
		{/if}
	</GlassPressable>
{/snippet}
