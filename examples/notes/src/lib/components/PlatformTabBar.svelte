<script lang="ts">
	import { Text, View } from '@sveltynx/kit/components';
	import { device } from 'sveltynx/device';
	import * as compose from '@sveltynx/kit/jetpack-compose';
	import * as swiftUI from '@sveltynx/kit/swift-ui';

	let { items, active, onSelect, floating = false }: {
		items: readonly swiftUI.TabBarItem[];
		active: string;
		floating?: boolean;
		onSelect: (href: string) => void;
	} = $props();
	const colors = compose.available ? compose.useMaterialColors() : undefined;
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
	{:else if compose.available}
		<!-- Material's own bar. Its color goes on under the system's bar below it. -->
		<View style="padding-bottom: var(--safe-bottom); background-color: {colors?.current.surfaceContainer}">
			<compose.NavigationBar
				items={items.map((item) => ({ label: item.label, path: item.iconPath }))}
				selected={items.findIndex((item) => item.href === active)}
				onSelect={(index) => onSelect(items[index].href)}
			/>
		</View>
	{:else}
		<View class="flex flex-row border-t border-border bg-background" role="tablist">
			{#each items as item (item.href)}
				<button
					type="button"
					role="tab"
					aria-selected={active === item.href}
					class="h-14 flex-1 font-medium {active === item.href ? 'text-primary' : 'text-muted-foreground'}"
					ontap={() => onSelect(item.href)}
				><Text>{item.label}</Text></button>
			{/each}
		</View>
	{/if}
{/if}
