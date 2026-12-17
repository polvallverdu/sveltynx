<script lang="ts">
	import { device, theme } from 'sveltynx/device';
	import * as material from '@sveltynx/kit/material';
	import * as swiftUI from '@sveltynx/kit/swift-ui';

	let { items, active, onSelect, floating = false }: {
		items: readonly swiftUI.TabBarItem[];
		active: string;
		floating?: boolean;
		onSelect: (href: string) => void;
	} = $props();
</script>

{#if !device.keyboard}
	{#if swiftUI.available}
		<swiftUI.TabBar
			{items}
			{active}
			{onSelect}
			{floating}
			style={floating ? 'position: absolute; left: 0; right: 0; bottom: 0; z-index: 1' : undefined}
		/>
	{:else if material.available}
		<view style="padding-bottom: var(--safe-bottom)">
			<native-navigation-bar
				flatten={false}
				{items}
				{active}
				scheme={theme.current}
				class="h-20"
				onselect={(event: CustomEvent<{ href: string }>) => onSelect(event.detail.href)}
			></native-navigation-bar>
		</view>
	{:else}
		<view class="flex flex-row border-t border-border bg-background" role="tablist">
			{#each items as item (item.href)}
				<button
					type="button"
					role="tab"
					aria-selected={active === item.href}
					class="h-14 flex-1 font-medium {active === item.href ? 'text-primary' : 'text-muted-foreground'}"
					ontap={() => onSelect(item.href)}
				><text>{item.label}</text></button>
			{/each}
		</view>
	{/if}
{/if}
