<script lang="ts">
	import '../app.css';
	import { Icon, Tabs, Text, View } from '@sveltynx/kit/components';
	import { pageTransitions } from '@sveltynx/kit/transitions';
	import { device } from 'sveltynx/device';
	import DesktopSidebar from '#lib/components/DesktopSidebar.svelte';
	import Drawer from '#lib/components/ui/Drawer.svelte';
	import Toaster from '#lib/components/ui/Toaster.svelte';
	import { components, form, immersive, list, settings } from '#lib/icons.ts';
	import type { LayoutProps } from './$types';

	let open = $state(false);
	let { children }: LayoutProps = $props();

	pageTransitions();

	const items = [
		{ href: '/components', label: 'Components', icon: components },
		{ href: '/list', label: 'List', icon: list },
		{ href: '/form', label: 'Form', icon: form },
		{ href: '/settings', label: 'Settings', icon: settings }
	];
	// Only in the drawer: the tab bar keeps four.
	const more = [{ href: '/xr', label: 'Immersive', icon: immersive }];
</script>

<svelte:head><title>Gallery</title></svelte:head>

{#if device.platform === 'desktop'}
	<View class="flex h-full w-full flex-row">
		<DesktopSidebar />
		<View class="min-h-0 min-w-0 flex-1">{@render children()}</View>
	</View>
{:else}
	<Drawer bind:open>
		{#snippet drawer()}
			<Text class="px-6 pb-4 pt-6 text-3xl font-bold text-foreground">Gallery</Text>
			{#each [...items, ...more] as item (item.href)}
				<a href={item.href} class="flex h-14 flex-row items-center gap-4 px-6">
					<Icon path={item.icon} class="text-muted-foreground" />
					<Text class="text-base text-foreground">{item.label}</Text>
				</a>
			{/each}
		{/snippet}
		<Tabs {items}>
			{#snippet icon(item, active)}
				<Icon path={item.icon} class={active ? 'text-primary' : 'text-muted-foreground'} />
			{/snippet}
			{@render children()}
		</Tabs>
	</Drawer>
{/if}
<Toaster />
