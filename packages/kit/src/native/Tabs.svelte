<script>
	import ComposeHost from './ComposeHost.svelte';
	import ComposeNavigationBar from './ComposeNavigationBar.svelte';
	import ComposeNavigationRail from './ComposeNavigationRail.svelte';
	import GlassTabBar from './GlassTabBar.svelte';
	import Drawn from '../drawn/TabBar.svelte';
	import SwiftTabBar from './SwiftTabBar.svelte';
	import TabHost from './TabHost.svelte';
	import { device } from 'sveltynx/device';
	import { barItems } from './tab.js';
	import { colors, system } from './theme.js';

	let { items, children, icon, native, class: className = '' } = $props();

	/** Whether the remote is in the menu of a TV. */
	let menuOpen = $state(false);

	const c = $derived(colors());
	const whose = $derived(system(native));
	const roles = $derived({
		surfaceContainer: c.background,
		secondaryContainer: c.primary,
		onSecondaryContainer: c['primary-foreground'],
		secondary: c.foreground,
		onSurface: c.foreground,
		onSurfaceVariant: c['muted-foreground']
	});

	// The system's bars take lines. An `icon` that is something else is for the snippet.
	function iconPath(item) {
		if (item.iconPath !== undefined) return item.iconPath;
		if ([item.icon].flat().every((line) => typeof line === 'string')) return item.icon;
	}
	// Material's bar has an icon for each tab, and cannot show a view of the page.
	const hasIcons = $derived(items.every((item) => iconPath(item) !== undefined));
</script>

<TabHost
	{items}
	{children}
	side
	floats={whose === 'glass'}
	system={whose === 'ios'
		? {
				items: barItems(items.map((item) => ({ ...item, iconPath: iconPath(item) }))),
				backgroundColor: c.background,
				borderColor: c.border,
				selectedColor: c.primary,
				unselectedColor: c['muted-foreground']
			}
		: undefined}
>
	{#snippet bar({ items, active, open, rail })}
		{#if whose === 'ios'}
			<SwiftTabBar
				items={items.map((item) => ({ ...item, iconPath: iconPath(item) }))}
				{active}
				onSelect={(href) => open?.(undefined, href)}
				backgroundColor={c.background}
				borderColor={c.border}
				selectedColor={c.primary}
				unselectedColor={c['muted-foreground']}
				class={className}
			/>
		{:else if whose === 'glass' && !rail}
			<GlassTabBar
				items={items.map((item) => ({ ...item, iconPath: iconPath(item) }))}
				{active}
				onSelect={(href) => open?.(undefined, href)}
			/>
		{:else if (whose === 'android' || whose === 'glass') && hasIcons && rail}
			<!-- On a TV it is a menu that opens over the screens while the remote is in it. -->
			<view class="sveltynx-tabrail {className}" style={device.isTV && menuOpen ? 'width: calc(260px + var(--safe-left))' : undefined}>
				<ComposeHost colorOverrides={roles} style="width: {device.isTV && menuOpen ? 260 : 80}px{device.isTV ? '; flex: 1' : ''}">
					<ComposeNavigationRail
						containerColor="transparent"
						expands={device.isTV}
						items={items.map((item) => ({ label: item.label, path: iconPath(item) }))}
						selected={items.findIndex((item) => item.href === active)}
						onSelect={(index) => open?.(undefined, items[index]?.href ?? '')}
						onExpand={(next) => (menuOpen = next)}
					/>
				</ComposeHost>
			</view>
		{:else if whose === 'android' && hasIcons}
			<view class="sveltynx-tabbar-edge {className}" style="padding-bottom: var(--safe-bottom)">
				<ComposeHost colorOverrides={roles}>
					<ComposeNavigationBar
						items={items.map((item) => ({ label: item.label, path: iconPath(item) }))}
						selected={items.findIndex((item) => item.href === active)}
						onSelect={(index) => open?.(undefined, items[index]?.href ?? '')}
					/>
				</ComposeHost>
			</view>
		{:else}
			<Drawn {items} {active} {open} {icon} {rail} class={className} />
		{/if}
	{/snippet}
</TabHost>
