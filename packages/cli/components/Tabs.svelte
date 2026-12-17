<!-- The tabs at the bottom of the app. Put it in the outermost layout, around its children. On the phone they are tabs, and on the website links. -->
<script lang="ts" generics="Item extends TabItem">
	import type { Snippet } from 'svelte';
	import { TabHost, type TabItem } from '@sveltynx/kit/components';

	interface Props {
		/** The tabs. An item can have more fields, for `icon` to use. */
		items: readonly Item[];
		children: Snippet;
		/** Draws a tab's icon. */
		icon?: Snippet<[item: Item, active: boolean]>;
		class?: string;
	}
	let { items, children, icon, class: className = '' }: Props = $props();
</script>

<TabHost {items} {children}>
	{#snippet bar({ items, active, open })}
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
	{/snippet}
</TabHost>
