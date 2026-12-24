<!-- A hike with its map, numbers, climb and photos: in the journal, and on the website for everyone. -->
<script lang="ts">
	import { Image, ScrollView, Shape, Text, View } from '@sveltynx/kit/components';
	import { device } from 'sveltynx/device';
	import type { Snippet } from 'svelte';
	import { distance, duration, height, longDay, pace } from '#lib/format.ts';
	import type { Hike, Point } from '#lib/hike.ts';
	import RouteMap from '#lib/map/RouteMap.svelte';
	import { samples } from '#lib/samples/photos.ts';
	import Climb from './Climb.svelte';
	import Stat from './Stat.svelte';
	import StatusBar from './StatusBar.svelte';

	interface Props {
		hike: Pick<Hike, 'startedAt' | 'simulated' | 'points' | 'photos' | 'meters' | 'ascent' | 'seconds'> & Partial<Pick<Hike, 'notes'>>;
		/** The address of a photo that did not come with the app. */
		addressOf: (name: string) => string;
		/** The title: a field in the journal, and text for others. */
		heading: Snippet;
		/** Comes after the numbers. */
		children?: Snippet;
		/** Comes after the photos. */
		end?: Snippet;
		/** Lies over the map, such as a way back. */
		over?: Snippet;
	}
	let { hike, addressOf, heading, children, end, over }: Props = $props();

	let at = $state.raw<Point>();
	/** Where Tailwind's `lg:` starts. */
	const wide = $derived(device.window.width >= 1024);

	// The route is there before the map is, and also without JavaScript.
	const outline = $derived.by(() => {
		const [latitudes, longitudes] = [hike.points.map(([one]) => one), hike.points.map(([, one]) => one)];
		const [bottom, top] = [Math.min(...latitudes), Math.max(...latitudes)];
		const [left, right] = [Math.min(...longitudes), Math.max(...longitudes)];
		const narrow = Math.cos((top * Math.PI) / 180);
		const width = (right - left) * narrow;
		const size = Math.max(width, top - bottom, 1e-6);
		const place = ([latitude, longitude]: Point) => [
			50 + (((longitude - left) * narrow - width / 2) / size) * 84,
			50 - ((latitude - bottom - (top - bottom) / 2) / size) * 84
		];
		return hike.points.map((point, index) => `${index ? 'L' : 'M'}${place(point).map((one) => one.toFixed(1)).join(' ')}`).join('');
	});
</script>

<View class="relative h-full">
	<!-- Not in the `<ScrollView>`, or they would scroll away with the map. -->
	<StatusBar />
	{@render over?.()}
	<ScrollView class="h-full">
		<View class="flex flex-col lg:h-screen lg:flex-row">
			<View class="relative h-[360px] bg-secondary lg:h-full lg:flex-1">
				{#if device.platform === 'web'}
					<View class="absolute bottom-0 left-0 right-0 top-0 flex items-center justify-center">
						<Shape viewBox="0 0 100 100" path={outline} strokeWidth={4} class="h-80 w-80 text-foreground" />
					</View>
				{/if}
				<!-- On a phone the page scrolls from the map. A wide window has the map next to the page, and a
				     mouse can do both. -->
				<RouteMap
					points={hike.points}
					photos={hike.photos}
					notes={hike.notes ?? []}
					{at}
					still={device.platform !== 'web' && !wide}
					padding={{ top: device.safeArea.top }}
					class="h-full w-full"
				/>
			</View>
			<ScrollView class="lg:h-full lg:w-[520px]">
				<View class="flex flex-col gap-8 pb-12 pt-6 lg:pt-[calc(24px+var(--safe-top))]">
					<View class="flex flex-col px-5 lg:px-10">
						<Text class="text-base text-muted-foreground">{longDay(hike.startedAt)}</Text>
						{@render heading()}
						{#if hike.simulated}
							<Text class="mt-1 text-base text-muted-foreground">Simulated. Nobody walked this one.</Text>
						{/if}
					</View>
					<View class="flex flex-row flex-wrap gap-y-6 px-5 lg:px-10">
						<Stat label="Distance" measure={distance(hike.meters)} class="w-1/2" />
						<Stat label="Climbed" measure={height(hike.ascent)} class="w-1/2" />
						<Stat label="Walking" measure={duration(hike.seconds)} class="w-1/2" />
						<Stat label="Pace" measure={pace(hike.seconds, hike.meters)} class="w-1/2" />
					</View>
					<View class="px-5 lg:px-10"><Climb points={hike.points} bind:at /></View>
					{@render children?.()}
					{#each hike.photos as photo (photo.name)}
						{@const sample = samples[photo.name]}
						<View class="flex flex-col lg:px-10">
							<Image
								src={sample?.src ?? addressOf(photo.name)}
								class="aspect-[3/2] w-full"
								alt={photo.caption || 'A photo of the hike'}
							/>
							{#if photo.caption}<Text class="px-5 pt-3 text-lg text-foreground lg:px-0">{photo.caption}</Text>{/if}
							{#if sample}<Text class="px-5 text-sm text-muted-foreground lg:px-0">Photo: {sample.credit}</Text>{/if}
						</View>
					{/each}
					{@render end?.()}
				</View>
			</ScrollView>
		</View>
	</ScrollView>
</View>
