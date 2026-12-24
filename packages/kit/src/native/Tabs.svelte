<script>
	import ComposeHost from './ComposeHost.svelte';
	import ComposeNavigationBar from './ComposeNavigationBar.svelte';
	import ComposeNavigationRail from './ComposeNavigationRail.svelte';
	import Drawn from '../drawn/TabBar.svelte';
	import SwiftTabBar from './SwiftTabBar.svelte';
	import TabHost from './TabHost.svelte';
	import { barItems } from './tab.js';
	import { colors, system } from './theme.js';

	let { items, children, icon, native, class: className = '' } = $props();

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
		{:else if whose === 'android' && hasIcons && rail}
			<view class="sveltynx-tabrail {className}">
				<ComposeHost colorOverrides={roles} style="width: 80px">
					<ComposeNavigationRail
						containerColor="transparent"
						items={items.map((item) => ({ label: item.label, path: iconPath(item) }))}
						selected={items.findIndex((item) => item.href === active)}
						onSelect={(index) => open?.(undefined, items[index]?.href ?? '')}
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
