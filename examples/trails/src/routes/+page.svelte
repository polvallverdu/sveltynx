<script lang="ts">
	import HikeEntry from '#lib/components/HikeEntry.svelte';
	import { Header, ScrollView, Text, View } from '@sveltynx/kit/components';
	import Sign from '#lib/components/Sign.svelte';
	import Weeks from '#lib/components/Weeks.svelte';
	import { clock, distance, height, inWords, liveDistance } from '#lib/format.ts';
	import { weeksOf } from '#lib/hike.ts';
	import { recorder } from '#lib/recorder.svelte.ts';
	import { showWeek } from '#lib/week.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	// The journal is under every other screen, so it hears of each change.
	$effect(() => void showWeek(data.hikes));

	const weeks = $derived(weeksOf(data.hikes));
	const thisWeek = $derived(distance(weeks.at(-1) ?? 0));
	const total = $derived(data.hikes.reduce((sum, hike) => sum + hike.meters, 0));
	const climbed = $derived(data.hikes.reduce((sum, hike) => sum + hike.ascent, 0));
</script>

<View class="flex h-full flex-col">
	<!-- `sticky` is for the website, where the browser scrolls the whole page. -->
	<Header title="Trails" class="sticky top-0 z-10 border-b border-border px-5 lg:px-[max(2rem,calc(50vw-34rem))]" />
	<ScrollView class="min-h-0 flex-1">
		<View class="mx-auto flex w-full flex-col gap-7 pb-8 pt-4 lg:max-w-6xl lg:px-8">
			<View class="flex flex-row flex-wrap justify-between gap-x-4 gap-y-3 px-5 lg:px-0">
				<View class="flex max-w-full shrink-0 flex-col">
					<Text class="text-base text-muted-foreground">Last 7 days</Text>
					<View class="mt-1 flex flex-row flex-wrap items-baseline gap-1.5">
						<Text class="whitespace-nowrap font-sign text-[15.6vw] leading-none text-foreground sm:text-[64px]">{thisWeek.value}</Text>
						<Text class="whitespace-nowrap font-sign text-[6.8vw] leading-none text-foreground sm:text-[28px]">{thisWeek.unit}</Text>
					</View>
				</View>
				<Weeks {weeks} class="ml-auto shrink-0 pb-2" />
			</View>
			<View class="flex flex-col gap-8 lg:grid lg:grid-cols-2 lg:gap-x-8 lg:gap-y-12">
				{#each data.hikes as hike (hike.id)}
					<HikeEntry {hike} />
				{:else}
					<Text class="px-5 text-lg text-muted-foreground lg:px-0">Your hikes will be here.</Text>
				{/each}
			</View>
			{#if data.hikes.length}
				<Text class="px-5 text-base text-muted-foreground lg:px-0">
					{data.hikes.length} hikes, {inWords(distance(total))} and {inWords(height(climbed))} up in all.
				</Text>
			{/if}
		</View>
	</ScrollView>
	<View class="sticky bottom-0 flex flex-row justify-center border-t border-border bg-background px-5 pb-[calc(12px+var(--safe-bottom))] pt-3">
		<a href="/record" class="flex-1 active:opacity-80 lg:max-w-md">
			<Sign class="min-h-14">
				<Text class="py-2 text-center font-sign text-2xl text-primary-foreground">
					{#if recorder.status === 'idle'}
						Start a hike
					{:else}
						{inWords(liveDistance(recorder.meters))}, {recorder.status === 'paused' ? 'paused' : clock(recorder.seconds)}
					{/if}
				</Text>
			</Sign>
		</a>
	</View>
</View>
