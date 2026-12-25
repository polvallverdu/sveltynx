<script lang="ts">
	import '../app.css';
	import * as QuickActions from '@sveltynx/quick-actions';
	import { View } from '@sveltynx/kit/components';
	import { onMount, untrack } from 'svelte';
	import { device } from 'sveltynx/device';
	import { browser } from '$app/env';
	import { goto, onNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import { openOutbox, setApp, View as ListView } from '#lib/app.svelte.ts';
	import NoteList from '#lib/components/NoteList.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();

	// One for each person, so that nobody sends or sees what another one wrote on this device.
	const user = $derived(data.user?.id);
	const outbox = $derived(browser && user ? openOutbox(user) : undefined);
	const view = new ListView(untrack(() => page.url.searchParams));
	setApp({
		view,
		get outbox() {
			return outbox;
		}
	});

	const isApp = $derived(Boolean(user && page.route.id?.startsWith('/(app)')));
	const isHome = $derived(page.route.id === '/(app)');
	// On a phone every page is a screen of its own, and the list is one of them. In a wide window it
	// stays next to the others. A website does both with its styles, as the server knows no window.
	const hasSide = $derived(isApp && (device.platform === 'web' || device.window.width >= 768));

	// The phone moves its screens by itself.
	if (device.platform === 'web') {
		onNavigate((navigation) => {
			if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
			return new Promise((resolve) => {
				document.startViewTransition(async () => {
					resolve();
					await navigation.complete;
				});
			});
		});
	}

	onMount(() => {
		// "New note" in the menu of the app's icon.
		const open = ({ params }: QuickActions.Action) => {
			if (typeof params?.href === 'string') void goto(params.href);
		};
		if (QuickActions.initial) open(QuickActions.initial);
		const actions = QuickActions.addListener(open);
		return () => actions.remove();
	});
</script>

<svelte:head><title>Notes</title></svelte:head>

<View class="flex h-full flex-row bg-background font-sans {isApp ? 'md:h-screen' : ''}">
	{#if hasSide}
		<View class="{isHome ? 'flex w-full' : 'hidden'} min-h-0 flex-col md:flex md:w-[380px] md:border-r md:border-border">
			{#key user}<NoteList />{/key}
		</View>
	{/if}
	<View class="{hasSide && isHome ? 'hidden md:flex' : 'flex'} page min-h-0 min-w-0 flex-1 flex-col">
		{@render children()}
	</View>
	<Notice />
</View>

<style>
	.page {
		view-transition-name: page;
	}
</style>
