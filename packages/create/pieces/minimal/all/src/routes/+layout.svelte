<script lang="ts">
	import '../app.css';
	import { openTapped } from '#lib/notifications.ts'; //? notifications
	import { useNewVersion } from '#lib/new-version.ts'; //? pwa
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
 //? notifications | pwa
	openTapped(); //? notifications
	useNewVersion(); //? pwa
</script>

<svelte:head><title>__NAME__</title></svelte:head>

{@render children()}
