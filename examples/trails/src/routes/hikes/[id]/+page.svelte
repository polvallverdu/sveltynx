<script lang="ts">
	import { goto, invalidate } from '$app/navigation';
	import { confirm } from '@sveltynx/dialogs';
	import { device } from 'sveltynx/device';
	import BackButton from '#lib/components/BackButton.svelte';
	import Climb from '#lib/components/Climb.svelte';
	import StatusBar from '#lib/components/StatusBar.svelte';
	import Stat from '#lib/components/Stat.svelte';
	import { deleteHike, HIKES, renameHike } from '#lib/db.ts';
	import { distance, duration, height, longDay, pace } from '#lib/format.ts';
	import type { Point } from '#lib/hike.ts';
	import RouteMap from '#lib/map/RouteMap.svelte';
	import { pictures } from '#lib/samples/photos.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const hike = $derived(data.hike);
	let title = $derived(data.hike?.title ?? '');
	let at = $state.raw<Point>();

	async function rename() {
		if (!hike) return;
		if (!title.trim()) title = hike.title;
		else if (title !== hike.title) {
			await renameHike(hike.id, title.trim());
			await invalidate(HIKES);
		}
	}

	async function remove() {
		if (!hike) return;
		const sure = await confirm('Delete this hike?', `${hike.title} goes from this journal for good.`, {
			ok: 'Delete',
			destructive: true
		});
		if (!sure) return;
		await deleteHike(hike.id);
		await goto('/', { replace: true });
		await invalidate(HIKES);
	}
</script>

<svelte:head><title>{title || 'Hike'} · Trails</title></svelte:head>

{#if hike}
	<view class="relative h-full">
		<!-- Not in the `<scroll-view>`, or they would scroll away with the map. -->
		<StatusBar />
		<BackButton class="absolute left-4 top-3 z-10" />
		<scroll-view scroll-orientation="vertical" class="h-full">
			<view class="flex flex-col lg:h-screen lg:flex-row">
				<view class="h-[360px] lg:h-full lg:flex-1">
					<!-- On a phone the page scrolls from the map. A mouse can do both. -->
					<RouteMap
						points={hike.points}
						photos={hike.photos}
						{at}
						still={device.platform !== 'web'}
						padding={{ top: device.safeArea.top }}
						class="h-full w-full"
					/>
				</view>
				<view class="flex flex-col gap-8 pb-12 pt-6 lg:h-full lg:w-[520px] lg:overflow-y-auto lg:pt-12">
					<view class="flex flex-col px-5 lg:px-10">
						<text class="text-base text-muted-foreground">{longDay(hike.startedAt)}</text>
						<input
							bind:value={title}
							onblur={rename}
							onconfirm={rename}
							aria-label="Title"
							class="h-12 font-sign text-[34px] text-foreground"
						/>
						{#if hike.simulated}
							<text class="mt-1 text-base text-muted-foreground">Simulated. Nobody walked this one.</text>
						{/if}
					</view>
					<view class="flex flex-row flex-wrap gap-y-6 px-5 lg:px-10">
						<Stat label="Distance" measure={distance(hike.meters)} class="w-1/2" />
						<Stat label="Climbed" measure={height(hike.ascent)} class="w-1/2" />
						<Stat label="Walking" measure={duration(hike.seconds)} class="w-1/2" />
						<Stat label="Pace" measure={pace(hike.seconds, hike.meters)} class="w-1/2" />
					</view>
					<view class="px-5 lg:px-10"><Climb points={hike.points} bind:at /></view>
					{#each hike.photos as photo (photo.name)}
						{@const picture = pictures[photo.name]}
						{#if picture}
							<view class="flex flex-col lg:px-10">
								<image src={picture.src} mode="aspectFill" class="aspect-[3/2] w-full" alt={photo.caption} />
								<view class="flex flex-col px-5 pt-3 lg:px-0">
									<text class="text-lg text-foreground">{photo.caption}</text>
									<text class="text-sm text-muted-foreground">Photo: {picture.credit}</text>
								</view>
							</view>
						{/if}
					{/each}
					<button class="mx-5 h-12 items-start justify-center active:opacity-70 lg:mx-10" ontap={remove}>
						<text class="font-strong text-base text-destructive">Delete hike</text>
					</button>
				</view>
			</view>
		</scroll-view>
	</view>
{/if}
