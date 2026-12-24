<script lang="ts">
	import { device } from 'sveltynx/device';
	import { Header, Text, View } from '@sveltynx/kit/components';
	import HikeView from '#lib/components/HikeView.svelte';
	import { date, distance, height, inWords } from '#lib/format.ts';
	import { makeHike } from '#lib/hike.ts';
	import type { PublishedHike } from '#lib/publish.ts';
	import { samples } from '#lib/samples/photos.ts';
	import type { PageProps } from './$types';

	let { data, params }: PageProps = $props();

	// The numbers are those of the whole route. The one that is sent has fewer points.
	const sent: PublishedHike = $derived(JSON.parse(data.hike));
	const hike = $derived({ ...makeHike({ ...sent, id: '' }, sent.points), meters: sent.meters, ascent: sent.ascent });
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
		{#if device.platform !== 'web'}<Header title={hike.title} back="/" transparent />{/if}
	{/snippet}
	{#snippet heading()}
		<Text role="heading" aria-level="1" class="font-sign text-[34px] leading-10 text-foreground">{hike.title}</Text>
	{/snippet}
	{#snippet end()}
		<View class="flex flex-col gap-3 border-t border-border px-5 pt-6 lg:mx-10 lg:px-0">
			<Text class="text-base text-muted-foreground">Recorded with Trails by someone without an account. This page goes away on {date(data.until)}.</Text>
			<View class="flex flex-row flex-wrap gap-x-6 gap-y-3">
				<a href="/" class="active:opacity-70"><Text class="font-strong text-base text-foreground">Try Trails</Text></a>
				<a href="/h/{params.id}/report" class="active:opacity-70"><Text class="text-base text-muted-foreground">Report this page</Text></a>
			</View>
		</View>
	{/snippet}
</HikeView>
