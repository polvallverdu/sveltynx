<script>
	import '../app.css';
	import { Icon, Tabs } from '@sveltynx/kit/components';
	import Toaster from '#lib/components/ui/Toaster.svelte';

	let { children } = $props();
	const items = [
		{ href: '/', label: 'Notes', icon: ['M4 5h16', 'M4 12h16', 'M4 19h10'] },
		{ href: '/search', label: 'Search', icon: ['M11 4a7 7 0 1 0 0 14a7 7 0 0 0 0-14', 'm21 21-5-5'] },
		{ href: '/settings', label: 'Settings', icon: ['M4 8h10', 'M18 8h2', 'M16 6v4', 'M4 16h2', 'M10 16h10', 'M8 14v4'] }
	];
</script>

<Tabs {items}>
	{#snippet icon(item, active)}
		<Icon path={item.icon} class={active ? 'text-primary' : 'text-muted-foreground'} />
	{/snippet}
	{@render children()}
</Tabs>
<Toaster />
