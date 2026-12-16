<script>
	import { Tabs } from '@sveltynx/kit/components';
	let { children } = $props();
	const items = [{ href: '/', label: 'Home' }, { href: '/search', label: 'Search' }, { href: '/settings', label: 'Settings' }];
</script>

<Tabs {items}>{@render children()}</Tabs>
