<script lang="ts">
	import '../app.css';
	import { page } from '$app/state';
	import { Icon } from '@sveltynx/kit/components';
	import { device } from 'sveltynx/device';
	import Drawer from '#lib/components/ui/Drawer.svelte';
	import Tabs from '#lib/components/ui/Tabs.svelte';
	import Toaster from '#lib/components/ui/Toaster.svelte';
	import { notes, plus, search, settings } from '#lib/icons.ts';
	import type { LayoutProps } from './$types';

	let open = $state(false);
	let { data, children }: LayoutProps = $props();

	const items = [
		{ href: '/', label: 'Notes', icon: notes },
		{ href: '/search', label: 'Search', icon: search },
		{ href: '/settings', label: 'Settings', icon: settings }
	];
</script>

<svelte:head><title>Notes</title></svelte:head>

{#if data.user && device.platform === 'desktop' && page.route.id !== '/components'}
	<view class="flex h-full w-full flex-row bg-background">
		<view class="w-52 shrink-0 gap-1 border-r border-border bg-muted p-3">
			<text class="px-3 py-2 text-lg font-semibold text-foreground">Notes</text>
			{#each [{ href: '/notes/new', label: 'New note', icon: plus }, ...items] as item (item.href)}
				<a
					href={item.href}
					aria-current={page.url.pathname === item.href ? 'page' : undefined}
					class="flex h-9 flex-row items-center gap-2 rounded-md px-3 {page.url.pathname === item.href ? 'bg-accent' : ''}"
				>
					<Icon path={item.icon} class="text-muted-foreground" />
					<text class="text-sm text-foreground">{item.label}</text>
				</a>
			{/each}
		</view>
		<view class="min-w-0 flex-1">{@render children()}</view>
	</view>
{:else if data.user || page.route.id === '/components'}
	<Drawer bind:open>
		{#snippet drawer()}
			<text class="px-6 pb-4 pt-6 text-3xl font-bold text-foreground">Notes</text>
			{#if !data.user}
				<button class="mx-6 h-12 text-left text-foreground" ontap={() => (open = false)}><text>Close drawer</text></button>
			{/if}
			{#each (data.user ? [{ href: '/notes/new', label: 'New note', icon: plus }, ...items] : []) as item (item.href)}
				<a href={item.href} class="flex h-14 flex-row items-center gap-4 px-6">
					<Icon path={item.icon} class="text-muted-foreground" />
					<text class="text-base text-foreground">{item.label}</text>
				</a>
			{/each}
		{/snippet}
		{#if data.user}
			<Tabs {items}>
				{#snippet icon(item, active)}
					<Icon path={item.icon} class={active ? 'text-primary' : 'text-muted-foreground'} />
				{/snippet}
				{@render children()}
			</Tabs>
		{:else}
			{@render children()}
		{/if}
	</Drawer>
{:else}
	{@render children()}
{/if}
<Toaster />
