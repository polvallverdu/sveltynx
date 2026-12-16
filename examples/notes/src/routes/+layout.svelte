<script>
	import '../app.css';
	import { Icon, Tabs } from '@sveltynx/kit/components';
	import Toaster from '#lib/components/ui/Toaster.svelte';
	import { notes, search, settings } from '#lib/icons.js';

	let { data, children } = $props();

	const items = [
		{ href: '/', label: 'Notes', icon: notes },
		{ href: '/search', label: 'Search', icon: search },
		{ href: '/settings', label: 'Settings', icon: settings }
	];
</script>

<svelte:head><title>Notes</title></svelte:head>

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
<Toaster />
