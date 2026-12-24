<script lang="ts">
	import '../app.css';
	import { View } from '@sveltynx/kit/components';
	import { offerToGoOn } from '#lib/finish.ts';
	import { recorder } from '#lib/recorder.svelte.ts';
	import * as QuickActions from '@sveltynx/quick-actions';
	import { goto } from '$app/navigation';
	import { onMount } from 'svelte';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	onMount(() => {
		void recorder.open().then((lost) => (lost ? offerToGoOn() : undefined));

		// "Start a hike" in the menu of the app's icon.
		const open = ({ params }: QuickActions.Action) => {
			if (typeof params?.href === 'string') void goto(params.href);
		};
		if (QuickActions.initial) open(QuickActions.initial);
		const actions = QuickActions.addListener(open);
		return () => actions.remove();
	});
</script>

<svelte:head><title>Trails</title></svelte:head>

<View class="h-full font-sans">{@render children()}</View>
