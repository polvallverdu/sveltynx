<script lang="ts">
	import { goto } from '$app/navigation';
	import { addNotificationReceivedListener, addNotificationResponseReceivedListener } from '@sveltynx/notifications';
	import { pageTransitions } from '@sveltynx/kit/transitions';
	import { onMount } from 'svelte';
	import '../app.css';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	pageTransitions();

	// A tap on a notification opens the screen in its data, also if it started the app.
	onMount(() => {
		const taps = addNotificationResponseReceivedListener(({ notification, actionIdentifier, userText }) => {
			console.info(`CHECK NOTE response ${notification.request.identifier} ${actionIdentifier} ${userText}`);
			const { url } = notification.request.content.data ?? {};
			if (typeof url === 'string') goto(url);
		});
		const arrivals = addNotificationReceivedListener(({ request: { identifier, content, trigger } }) =>
			console.info(`CHECK NOTE came ${JSON.stringify({ identifier, title: content.title, data: content.data, trigger })}`)
		);
		return () => {
			taps.remove();
			arrivals.remove();
		};
	});
</script>

<svelte:head><title>Native modules</title></svelte:head>

{@render children()}
