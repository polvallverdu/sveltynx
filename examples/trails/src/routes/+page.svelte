<script lang="ts">
	import HikeEntry from '#lib/components/HikeEntry.svelte';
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

<view class="flex h-full flex-col">
	<!-- `sticky` is for the website, where the browser scrolls the whole page. -->
	<view class="sticky top-0 z-10 border-b border-border bg-background" style="padding-top: var(--safe-top)">
		<view class="mx-auto flex h-14 w-full flex-col justify-center px-5 lg:h-20 lg:max-w-6xl lg:px-8">
			<text role="heading" aria-level="1" class="font-sign text-2xl text-foreground">Trails</text>
		</view>
	</view>
	<scroll-view scroll-orientation="vertical" class="min-h-0 flex-1">
		<view class="mx-auto flex w-full flex-col gap-7 pb-8 pt-4 lg:max-w-6xl lg:px-8">
			<view class="flex flex-row justify-between gap-4 px-5 lg:px-0">
				<view class="flex shrink-0 flex-col">
					<text class="text-base text-muted-foreground">Last 7 days</text>
					<view class="mt-1 flex flex-row items-baseline gap-1.5">
						<text class="font-sign whitespace-nowrap text-[15.6vw] leading-none sm:text-[64px] text-foreground">{thisWeek.value}</text>
						<text class="font-sign whitespace-nowrap text-[6.8vw] leading-none sm:text-[28px] text-foreground">{thisWeek.unit}</text>
					</view>
				</view>
				<Weeks {weeks} class="min-w-0 pb-2" />
			</view>
			<view class="flex flex-col gap-8 lg:grid lg:grid-cols-2 lg:gap-x-8 lg:gap-y-12">
				{#each data.hikes as hike (hike.id)}
					<HikeEntry {hike} />
				{:else}
					<text class="px-5 text-lg text-muted-foreground lg:px-0">Your hikes will be here.</text>
				{/each}
			</view>
			{#if data.hikes.length}
				<text class="px-5 text-base text-muted-foreground lg:px-0">
					{data.hikes.length} hikes, {inWords(distance(total))} and {inWords(height(climbed))} up in all.
				</text>
			{/if}
		</view>
	</scroll-view>
	<view class="sticky bottom-0 flex flex-row justify-center border-t border-border bg-background px-5 pb-[calc(12px+var(--safe-bottom))] pt-3">
		<a href="/record" class="flex-1 active:opacity-80 lg:max-w-md">
			<Sign class="h-14">
				<text class="font-sign text-2xl text-primary-foreground">
					{#if recorder.status === 'idle'}
						Start a hike
					{:else}
						{inWords(liveDistance(recorder.meters))}, {recorder.status === 'paused' ? 'paused' : clock(recorder.seconds)}
					{/if}
				</text>
			</Sign>
		</a>
	</view>
</view>
