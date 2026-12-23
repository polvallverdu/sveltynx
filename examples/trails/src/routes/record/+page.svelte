<script lang="ts">
	import { alert } from '@sveltynx/dialogs';
	import { activateKeepAwakeAsync, deactivateKeepAwake } from '@sveltynx/keep-awake';
	import { requestForegroundPermissionsAsync } from '@sveltynx/location';
	import Header from '#lib/components/ui/Header.svelte';
	import Sign from '#lib/components/Sign.svelte';
	import StatusBar from '#lib/components/StatusBar.svelte';
	import Stat from '#lib/components/Stat.svelte';
	import Switch from '#lib/components/ui/Switch.svelte';
	import { finish } from '#lib/finish.ts';
	import { clock, height, liveDistance, pace } from '#lib/format.ts';
	import RouteMap from '#lib/map/RouteMap.svelte';
	import { recorder } from '#lib/recorder.svelte.ts';
	import { camera, microphone } from '#lib/icons.ts';
	import { mayUse } from '#lib/permission.ts';
	import { voice } from '#lib/voice.svelte.ts';
	import { Icon } from '@sveltynx/kit/components';
	import { device } from 'sveltynx/device';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let staysOn = $state(false);
	const far = $derived(liveDistance(recorder.meters));

	$effect(() => {
		if (!staysOn || recorder.status !== 'recording') return;
		void activateKeepAwakeAsync();
		return () => void deactivateKeepAwake();
	});

	// In pixels: the map has the same height with large text.
	const round = 'flex h-[56px] flex-row items-center justify-center rounded-full border border-input bg-background active:opacity-80';

	const talk = () => (voice.isOn ? voice.stop() : voice.start());

	async function start(simulated: boolean) {
		if (!simulated) {
			const isAllowed = await mayUse(
				requestForegroundPermissionsAsync,
				'Trails cannot see where you are',
				'Allow the location to record a hike, or simulate one.'
			);
			if (!isAllowed) return;
		}
		try {
			await recorder.start({ simulated });
		} catch (problem) {
			console.error(problem);
			await alert('No location', 'Turn the location on and try again.');
		}
	}
</script>

<svelte:head><title>Record · Trails</title></svelte:head>

{#snippet wide(label: string, act: () => unknown)}
	<button class="flex-1 active:opacity-80" ontap={act}>
		<Sign class="h-14"><text class="font-sign text-[5.8vw] text-primary-foreground sm:text-2xl">{label}</text></Sign>
	</button>
{/snippet}
{#snippet quiet(label: string, act: () => unknown)}
	<button class="h-14 flex-1 items-center justify-center bg-secondary active:opacity-80" ontap={act}>
		<text class="font-sign text-[5.8vw] text-secondary-foreground sm:text-2xl">{label}</text>
	</button>
{/snippet}

<view class="flex h-full flex-col lg:flex-row">
	<view class="relative min-h-0 flex-1">
		<RouteMap
			points={recorder.points}
			at={recorder.here}
			photos={recorder.moments.filter(({ kind }) => kind === 'photo')}
			notes={recorder.moments.filter(({ kind }) => kind === 'voice')}
			center={recorder.here ?? data.lastStart}
			class="h-full w-full"
		/>
		<StatusBar />
		<Header title="Record" back="/" transparent />
		{#if recorder.simulated && recorder.status !== 'idle'}
			<!-- With large text it takes two lines, next to the way back. -->
			<view class="absolute left-20 right-0 top-3 z-10 flex flex-row justify-end" style="margin-top: var(--safe-top)">
				<text class="bg-foreground px-4 py-2 font-strong text-base text-background">Simulated, 60 times as fast</text>
			</view>
		{/if}
		{#if recorder.here}
			<view class="absolute right-4 flex flex-col items-end gap-[12px] {device.platform === 'ios' ? 'bottom-[calc(36px+1.25rem)]' : 'bottom-4 lg:bottom-12'}">
				<button class="{round} w-[56px] {voice.isOn ? 'w-[128px] gap-2' : ''}" aria-label={voice.isOn ? 'Stop the voice note' : 'Record a voice note'} ontap={talk}>
					{#if voice.isOn}
						<view class="h-4 w-4 bg-destructive"></view>
						<text class="font-sign text-[24px] text-foreground">{clock(voice.seconds).slice(2)}</text>
					{:else}
						<Icon path={microphone} class="text-foreground" />
					{/if}
				</button>
				<a href="/record/photo" aria-label="Take a photo" class="{round} w-[56px]">
					<Icon path={camera} class="text-foreground" />
				</a>
			</view>
		{/if}
	</view>
	<view class="flex flex-col gap-6 bg-background px-5 pb-[calc(16px+var(--safe-bottom))] pt-6 lg:w-[420px] lg:justify-center lg:px-10">
		{#if recorder.status === 'idle'}
			<view class="flex flex-col gap-1">
				<text role="heading" aria-level="1" class="font-sign text-[34px] leading-10 text-foreground">Ready when you are</text>
				<text class="text-base text-muted-foreground">Your route goes on with the phone in your pocket and the screen off.</text>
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
				<text class="font-sign whitespace-nowrap text-[21.4vw] leading-none sm:text-[88px] text-foreground">{far.value}</text>
				<text class="font-sign whitespace-nowrap text-[8.8vw] leading-none sm:text-4xl text-muted-foreground">{far.unit}</text>
			</view>
			<view class="flex flex-row">
				<Stat label="Walking" measure={{ value: clock(recorder.seconds), unit: '' }} tight class="flex-1" />
				<Stat label="Pace" measure={pace(recorder.seconds, recorder.meters)} tight class="flex-1" />
				<Stat label="Climbed" measure={height(recorder.ascent)} tight class="flex-1" />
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
