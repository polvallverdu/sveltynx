<!-- The tabs at the bottom of the app. Put it in the outermost layout, around its children. On the phone they are tabs, and on the website links. -->
<script lang="ts" generics="Item extends TabItem & { systemImage?: string; iconPath?: string | readonly string[] }">
	import type { Snippet } from 'svelte';
	import { controls, TabHost, type TabItem } from '@sveltynx/kit/components';
	import * as swiftUI from '@sveltynx/kit/swift-ui';

	import { theme as scheme } from 'sveltynx/device';
	import tokens from '../../../theme.json';

	interface Props {
		/** The tabs. An item can have more fields, for `icon` to use. */
		items: readonly Item[];
		children: Snippet;
		/** Draws a tab's icon. */
		icon?: Snippet<[item: Item, active: boolean]>;
		class?: string;
		native?: boolean;
	}
	let { items, children, icon, native, class: className = '' }: Props = $props();
	const c = $derived(tokens[scheme.current]);

	function iconPath(item: Item) {
		if (item.iconPath !== undefined) return item.iconPath;
		if (!('icon' in item)) return;
		if (typeof item.icon === 'string') return item.icon;
		if (Array.isArray(item.icon) && item.icon.every((line) => typeof line === 'string')) return item.icon;
	}
</script>

<TabHost {items} {children}>
	{#snippet bar({ items, active, open })}
		{#if swiftUI.available && (native ?? controls.native)}
			<swiftUI.TabBar
				items={items.map((item) => ({ ...item, iconPath: iconPath(item) }))}
				{active}
				onSelect={(href) => open?.(undefined, href)}
				backgroundColor={c.background}
				borderColor={c.border}
				selectedColor={c.primary}
				unselectedColor={c['muted-foreground']}
				class={className}
			/>
		{:else}
			<view
				class="flex flex-row border-t border-border bg-background {className}"
				role={open ? 'tablist' : undefined}
				style="padding-bottom: var(--safe-bottom)"
			>
				{#each items as item (item.href)}
					{@const on = active === item.href}
					<a
						href={item.href}
						class="flex h-16 flex-1 flex-col items-center justify-center gap-1 active:opacity-70"
						role={open ? 'tab' : undefined}
						aria-label={item.label}
						aria-selected={open ? on : undefined}
						aria-current={!open && on ? 'page' : undefined}
						ontap={(event: unknown) => open?.(event, item.href)}
					>
						{@render icon?.(item, on)}
						<text class="text-xs font-medium {on ? 'text-primary' : 'text-muted-foreground'}">{item.label}</text>
					</a>
				{/each}
			</view>
		{/if}
	{/snippet}
</TabHost>
