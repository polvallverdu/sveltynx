<script lang="ts">
	import { goto } from '$app/navigation';
	import * as QuickActions from '@sveltynx/quick-actions';
	import { onMount } from 'svelte';
	import '../app.css';

	let { children } = $props();

	// An action with a page opens it, also when it started the app.
	onMount(() => {
		const open = (action: QuickActions.Action, how: string) => {
			console.info(`CHECK NOTE action ${how} ${action.id} ${JSON.stringify(action.params ?? null)}`);
			const href = action.params?.href;
			if (typeof href === 'string') setTimeout(() => goto(href));
		};
		if (QuickActions.initial) open(QuickActions.initial, 'cold');
		const subscription = QuickActions.addListener((action) => open(action, 'warm'));
		return () => subscription.remove();
	});
</script>

<svelte:head><title>Home screen</title></svelte:head>

{@render children()}
