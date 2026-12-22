<script lang="ts">
	import { goto, invalidate } from '$app/navigation';
	import { alert, confirm } from '@sveltynx/dialogs';
	import { activateKeepAwakeAsync, deactivateKeepAwake } from '@sveltynx/keep-awake';
	import { requestForegroundPermissionsAsync } from '@sveltynx/location';
	import BackButton from '#lib/components/BackButton.svelte';
	import Sign from '#lib/components/Sign.svelte';
	import Stat from '#lib/components/Stat.svelte';
	import Switch from '#lib/components/ui/Switch.svelte';
	import { HIKES } from '#lib/db.ts';
	import { clock, height, liveDistance, pace } from '#lib/format.ts';
	import RouteMap from '#lib/map/RouteMap.svelte';
	import { recorder } from '#lib/recorder.svelte.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let staysOn = $state(false);
	const far = $derived(liveDistance(recorder.meters));

	$effect(() => {
		if (!staysOn || recorder.status !== 'recording') return;
		void activateKeepAwakeAsync();
		return () => void deactivateKeepAwake();
	});

	async function start(simulated: boolean) {
		if (!simulated) {
			const { granted } = await requestForegroundPermissionsAsync();
			if (!granted) {
				await alert('Trails cannot see where you are', 'Allow the location in the settings to record a hike, or simulate one.');
				return;
			}
		}
		try {
			await recorder.start({ simulated });
		} catch {
			await alert('No location', 'Turn the location on and try again.');
		}
	}

	async function finish() {
		// Nothing to look at later.
		if (recorder.meters < 20) {
			const sure = await confirm('Throw this one away?', 'You have hardly moved, so there is nothing to keep.', {
				ok: 'Throw away',
				destructive: true
			});
			if (sure) recorder.discard();
			return;
		}
		const hike = await recorder.finish();
		await goto(`/hikes/${hike.id}`, { replace: true });
		await invalidate(HIKES);
	}
</script>

<svelte:head><title>Record · Trails</title></svelte:head>

{#snippet wide(label: string, act: () => unknown)}
	<button class="flex-1 active:opacity-80" ontap={act}>
		<Sign class="h-14"><text class="font-sign text-2xl text-primary-foreground">{label}</text></Sign>
	</button>
{/snippet}
{#snippet quiet(label: string, act: () => unknown)}
	<button class="h-14 flex-1 items-center justify-center bg-secondary active:opacity-80" ontap={act}>
		<text class="font-sign text-2xl text-secondary-foreground">{label}</text>
	</button>
{/snippet}

<view class="flex h-full flex-col lg:flex-row">
	<view class="relative min-h-0 flex-1">
		<RouteMap
			points={recorder.points}
			at={recorder.here}
			center={recorder.here ?? data.lastStart}
			class="h-full w-full"
		/>
		<view class="absolute left-0 right-0 top-0 bg-glass" style="height: var(--safe-top)"></view>
		<BackButton class="absolute left-4 top-3" />
		{#if recorder.simulated && recorder.status !== 'idle'}
			<view class="absolute right-0 top-3 bg-foreground px-4 py-2" style="margin-top: var(--safe-top)">
				<text class="font-strong text-base text-background">Simulated, 60 times as fast</text>
			</view>
		{/if}
	</view>
	<view class="flex flex-col gap-6 bg-background px-5 pb-[calc(16px+var(--safe-bottom))] pt-6 lg:w-[420px] lg:justify-center lg:px-10">
		{#if recorder.status === 'idle'}
			<view class="flex flex-col gap-1">
				<text role="heading" aria-level="1" class="font-sign text-[34px] leading-10 text-foreground">Ready when you are</text>
				<text class="text-base text-muted-foreground">Keep Trails open while you walk. It draws your route and counts the climb.</text>
			</view>
			<Switch bind:checked={staysOn} label="Keep the screen on" />
			<view class="flex flex-col gap-2">
				<view class="flex flex-row">{@render wide('Start', () => start(false))}</view>
				<button class="h-12 items-center justify-center active:opacity-70" ontap={() => start(true)}>
					<text class="font-strong text-base text-foreground">At a desk? Simulate a hike</text>
				</button>
			</view>
		{:else}
			<view class="flex flex-row items-baseline gap-2">
				<text class="font-sign text-[88px] leading-none text-foreground">{far.value}</text>
				<text class="font-sign text-4xl leading-none text-muted-foreground">{far.unit}</text>
			</view>
			<view class="flex flex-row">
				<Stat label="Walking" measure={{ value: clock(recorder.seconds), unit: '' }} class="flex-1" />
				<Stat label="Pace" measure={pace(recorder.seconds, recorder.meters)} class="flex-1" />
				<Stat label="Climbed" measure={height(recorder.ascent)} class="flex-1" />
			</view>
			<view class="flex flex-row gap-3">
				{#if recorder.status === 'recording'}
					{@render wide('Pause', () => recorder.pause())}
				{:else}
					{@render quiet('Finish', finish)}
					{@render wide('Resume', () => recorder.resume())}
				{/if}
			</view>
		{/if}
	</view>
</view>
