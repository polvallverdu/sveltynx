<script lang="ts">
	import { device } from 'sveltynx/device';
	import BackButton from '#lib/components/BackButton.svelte';
	import HikeView from '#lib/components/HikeView.svelte';
	import { distance, height, inWords } from '#lib/format.ts';
	import { makeHike } from '#lib/hike.ts';
	import { samples } from '#lib/samples/photos.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const hike = $derived(makeHike({ ...data.hike, id: '' }, data.hike.points));
	const about = $derived(`${inWords(distance(hike.meters))}, ${inWords(height(hike.ascent))} up`);
	const addressOf = (name: string) => `${data.address}/${name}`;
	const cover = $derived(hike.cover && new URL(samples[hike.cover]?.src ?? addressOf(hike.cover), data.address).href);
</script>

<svelte:head>
	<title>{hike.title} · Trails</title>
	<!-- What a chat or a social site shows for the link. -->
	<meta name="description" content={about} />
	<meta property="og:title" content={hike.title} />
	<meta property="og:description" content={about} />
	<meta property="og:url" content={data.address} />
	{#if cover}<meta property="og:image" content={cover} />{/if}
	<!-- For who has the link, and not for a search. -->
	<meta name="robots" content="noindex" />
</svelte:head>

<HikeView {hike} {addressOf}>
	{#snippet over()}
		<!-- A browser has its own. -->
		{#if device.platform !== 'web'}<BackButton class="absolute left-4 top-3 z-10" />{/if}
	{/snippet}
	{#snippet heading()}
		<text role="heading" aria-level="1" class="font-sign text-[34px] leading-10 text-foreground">{hike.title}</text>
	{/snippet}
	{#snippet end()}
		<a href="/" class="mx-5 active:opacity-70 lg:mx-10">
			<text class="text-base text-muted-foreground">Recorded with Trails. Open the journal</text>
		</a>
	{/snippet}
</HikeView>
