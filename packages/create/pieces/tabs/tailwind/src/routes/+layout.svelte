<script lang="ts">
	import '../app.css';
	import { Icon, Tabs } from '@sveltynx/kit/components';
	import { openTapped } from '#lib/notifications.ts'; //? notifications
	import { useNewVersion } from '#lib/new-version.ts'; //? pwa
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	// Icons are lines on a 24 by 24 grid, such as the ones at lucide.dev.
	const items = [
		{ href: '/', label: 'Home', icon: ['M4 11l8-7 8 7', 'M6 10v10h12v-10'] },
		{
			href: '/settings',
			label: 'Settings',
			icon: ['M4 8h10', 'M18 8h2', 'M16 6v4', 'M4 16h2', 'M10 16h10', 'M8 14v4']
		}
	];
 //? notifications | pwa
	openTapped(); //? notifications
	useNewVersion(); //? pwa
</script>

<svelte:head><title>__NAME__</title></svelte:head>

<Tabs {items}>
	{#snippet icon(item, active)}
		<Icon path={item.icon} class={active ? 'text-primary' : 'text-muted-foreground'} />
	{/snippet}
	{@render children()}
</Tabs>
