<script lang="ts">
	import { Image, Text, View } from '@sveltynx/kit/components';
	import type { HikeSummary } from '#lib/hike.ts';
	import { day, distance, duration, height, inWords } from '#lib/format.ts';
	import { pictureOf } from '#lib/files.ts';
	import Ridge from './Ridge.svelte';
	import Sign from './Sign.svelte';

	let { hike }: { hike: HikeSummary } = $props();

	const picture = $derived(hike.cover && pictureOf(hike.cover));
</script>

<a href="/hikes/{hike.id}" class="flex flex-col active:opacity-80">
	<View class="relative overflow-hidden {picture ? 'h-60' : 'h-40 bg-secondary'}">
		{#if picture}
			<Image src={picture} class="h-full w-full" alt="" />
			<Ridge profile={hike.profile} class="absolute bottom-0 left-0 h-20 w-full text-background" />
		{:else}
			<Ridge profile={hike.profile} tall={100} class="absolute bottom-0 left-0 h-28 w-full text-ridge" />
		{/if}
		<Sign class="absolute left-0 top-5 h-9">
			<Text class="font-sign text-xl text-primary-foreground">{inWords(distance(hike.meters))}</Text>
		</Sign>
	</View>
	<View class="flex flex-col gap-1 px-5 pt-2 lg:px-0">
		<Text class="font-sign text-[28px] leading-8 text-foreground">{hike.title}</Text>
		<Text class="text-base text-muted-foreground">
			{day(hike.startedAt)}, {inWords(duration(hike.seconds))}, {inWords(height(hike.ascent))} up{hike.simulated ? ', simulated' : ''}
		</Text>
	</View>
</a>
