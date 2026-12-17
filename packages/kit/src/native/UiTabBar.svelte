<script>
	import { device } from 'sveltynx/device';
	import ComposeNavigationBar from './ComposeNavigationBar.svelte';
	import GlassTabBar from './GlassTabBar.svelte';
	import SwiftTabBar from './SwiftTabBar.svelte';
	import { useMaterialColors } from './compose-colors.svelte.js';
	import { isGlass } from './controls.svelte.js';

	// `items` are the tabs: { href, label, systemImage, iconPath }. `active` is the `href` of the open one.
	let { items = [], active, onSelect, floating = false } = $props();
	const colors = device.platform === 'android' ? useMaterialColors() : undefined;
</script>

{#if !device.keyboard}
	{#if device.platform === 'ios'}
		<SwiftTabBar
			{items}
			{active}
			{onSelect}
			{floating}
			style={floating ? 'position: absolute; left: 0; right: 0; bottom: 0; z-index: 1' : undefined}
		/>
	{:else if isGlass()}
		<GlassTabBar {items} {active} {onSelect} />
	{:else if device.platform === 'android'}
		<!-- Material's own bar. Its color goes on under the system's bar below it. -->
		<view style="padding-bottom: var(--safe-bottom); background-color: {colors?.current.surfaceContainer}">
			<ComposeNavigationBar
				items={items.map((item) => ({ label: item.label, path: item.iconPath }))}
				selected={items.findIndex((item) => item.href === active)}
				onSelect={(index) => onSelect?.(items[index].href)}
			/>
		</view>
	{/if}
{/if}
