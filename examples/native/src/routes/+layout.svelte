<script lang="ts">
	import { goto } from '$app/navigation';
	import { addNotificationResponseReceivedListener } from '@sveltynx/notifications';
	import { onMount } from 'svelte';
	import '../app.css';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	// A tap on a notification opens the screen in its data, also if it started the app.
	onMount(() => {
		const taps = addNotificationResponseReceivedListener(({ notification, actionIdentifier, userText }) => {
			console.info(`CHECK NOTE response ${notification.request.identifier} ${actionIdentifier} ${userText}`);
			const { url } = notification.request.content.data ?? {};
			if (typeof url === 'string') goto(url);
		});
		return () => taps.remove();
	});
</script>

<svelte:head><title>Native modules</title></svelte:head>

{@render children()}
