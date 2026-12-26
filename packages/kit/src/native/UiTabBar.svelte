<script>
	import { device } from 'sveltynx/device';
	import ComposeNavigationBar from './ComposeNavigationBar.svelte';
	import GlassTabBar from './GlassTabBar.svelte';
	import SwiftTabBar from './SwiftTabBar.svelte';
	import AppKitToolbarTabs from './AppKitToolbarTabs.svelte';
	import { hasAppKit } from './appkit-context.js';
	import { useMaterialColors } from './compose-colors.svelte.js';
	import { isGlass } from './controls.svelte.js';

	// `items` are the tabs: { href, label, systemImage, iconPath }. `active` is the `href` of the open one.
	let { items = [], active, onSelect, floating = false } = $props();
	const colors = device.platform === 'android' ? useMaterialColors() : undefined;
</script>

{#if hasAppKit('ToolbarTabs')}
	<!-- On the Mac, as SwiftUI's TabView: a segmented group in the middle of the window's toolbar. -->
	<AppKitToolbarTabs
		items={items.map((item) => ({ id: item.href, label: item.label, symbol: item.systemImage }))}
		selected={active}
		onSelect={(href) => onSelect?.(href)}
	/>
{:else if device.platform === 'android'}
	<!-- It stays, so that it is ready when the keyboard goes. `TabHost` hides it together with its own. -->
	<view
		style="{isGlass() ? 'position: absolute; left: 0; right: 0; bottom: 0; z-index: 30;' : ''} {device.keyboard ? 'height: 0; overflow: hidden; visibility: hidden' : ''}"
	>
		{#if isGlass()}
			<GlassTabBar {items} {active} {onSelect} />
		{:else}
			<!-- Material's own bar. Its color goes on under the system's bar below it. -->
			<view style="padding-bottom: var(--safe-bottom); background-color: {colors?.current.surfaceContainer}">
				<ComposeNavigationBar
					items={items.map((item) => ({ label: item.label, path: item.iconPath }))}
					selected={items.findIndex((item) => item.href === active)}
					onSelect={(index) => onSelect?.(items[index].href)}
				/>
			</view>
		{/if}
	</view>
{:else if device.platform === 'ios' && !device.keyboard}
	<SwiftTabBar
		{items}
		{active}
		{onSelect}
		{floating}
		style={floating ? 'position: absolute; left: 0; right: 0; bottom: 0; z-index: 1' : undefined}
	/>
{/if}
