<script lang="ts">
	import '../app.css';
	import Drawer from '#lib/components/ui/Drawer.svelte';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
</script>

<Drawer>
	{#snippet drawer()}
		<a href="/" class="p-4"><text class="text-base text-foreground">Home</text></a>
		<a href="/settings" class="p-4"><text class="text-base text-foreground">Settings</text></a>
	{/snippet}
	{@render children()}
</Drawer>
