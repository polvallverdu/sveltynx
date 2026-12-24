<script lang="ts">
	import '../app.css';
	import { Text } from '@sveltynx/kit/components';
	import Drawer from '#lib/components/ui/Drawer.svelte';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
</script>

<Drawer>
	{#snippet drawer()}
		<a href="/" class="p-4"><Text class="text-base text-foreground">Home</Text></a>
		<a href="/settings" class="p-4"><Text class="text-base text-foreground">Settings</Text></a>
	{/snippet}
	{@render children()}
</Drawer>
