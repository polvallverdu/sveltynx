<script lang="ts">
	import '../app.css';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
</script>

<svelte:head><title>Trails</title></svelte:head>

<view class="h-full font-sans">{@render children()}</view>
