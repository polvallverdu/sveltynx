<!-- The heights of a hike. The slider under it is the distance, and walks along the route. -->
<script lang="ts">
	import { Shape, Slider } from '@sveltynx/kit/components';
	import { distance, height, inWords } from '#lib/format.ts';
	import { distancesOf, type Point, pointAt } from '#lib/hike.ts';

	interface Props {
		points: readonly Point[];
		/** Where the slider is. Nothing until it was moved. */
		at?: Point;
	}
	let { points, at = $bindable() }: Props = $props();

	const STEPS = 120;

	const along = $derived(distancesOf(points));
	const total = $derived(along.at(-1) ?? 0);
	const heights = $derived(
		Array.from({ length: STEPS + 1 }, (_, step) => pointAt(points, along, (total * step) / STEPS)[2])
	);
	const low = $derived(Math.min(...heights));
	const high = $derived(Math.max(...heights));
	const line = $derived(
		heights
			.map((meters, step) => `${step ? 'L' : 'M'}${step} ${(97 - ((meters - low) / Math.max(high - low, 50)) * 94).toFixed(1)}`)
			.join('')
	);

	let meters = $state(0);
	const move = (value: number) => {
		meters = value;
		at = pointAt(points, along, value);
	};
</script>

<view class="flex flex-col">
	<view class="flex flex-row items-baseline justify-between">
		<text role="heading" aria-level="2" class="font-sign text-2xl text-foreground">Climb</text>
		<text class="text-base text-muted-foreground">
			{#if at}
				{inWords(height(at[2]))} at {inWords(distance(meters))}
			{:else}
				{inWords(height(low))} to {inWords(height(high))}
			{/if}
		</text>
	</view>
	<view class="relative mt-4 h-28">
		<Shape viewBox="0 0 {STEPS} 100" path="{line}L{STEPS} 100L0 100Z" fill class="absolute left-0 top-0 h-full w-full text-secondary" />
		<Shape viewBox="0 0 {STEPS} 100" path={line} strokeWidth={2.5} class="absolute left-0 top-0 h-full w-full text-foreground" />
		{#if at}
			<!-- Moved with a `transform`, so the page is not laid out again at each step. -->
			<view class="absolute bottom-0 left-0 top-0 w-full" style="transform: translateX({(meters / total) * 100}%)">
				<view class="h-full w-0.5 bg-primary"></view>
			</view>
		{/if}
	</view>
	<Slider bind:value={() => meters, move} max={total} step={total / 200} aria-label="Distance along the hike" />
</view>
