<script lang="ts">
	import { page } from '$app/state';
	import { type AudioPlayer, type AudioStatus, createAudioPlayer, setAudioModeAsync } from '@sveltynx/audio';
	import { equal, fails } from '#lib/checks.ts';
	import { Button, Text } from '@sveltynx/kit/components';
	import Checks from '#lib/Checks.svelte';
	import Owned from './Owned.svelte';

	const address = (path: string) => new URL(path, page.url.href).href;
	const tone = address('/media/tone.mp3');
	const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
	async function until(what: string, ready: () => boolean, ms = 5000) {
		for (const started = Date.now(); !ready(); await sleep(20)) {
			if (Date.now() - started > ms) throw new Error(`waited ${ms} ms for ${what}`);
		}
	}
	const near = (found: number, wanted: number, by: number) => {
		if (Math.abs(found - wanted) > by) throw new Error(`found ${found}, wanted ${wanted} ± ${by}`);
	};

	// The page shows a player too, so the checks see a component that reads it.
	const shown = createAudioPlayer(tone);
	let renders = 0;
	$effect(() => {
		shown.currentTime;
		renders++;
	});

	let owned = $state(true);
	let ownedPlayer: AudioPlayer | undefined;

	const checks = {
		'loads and knows its length': async () => {
			const player = createAudioPlayer(tone);
			await until('loading', () => player.isLoaded);
			near(player.duration, 3, 0.05);
			equal([player.playing, player.currentTime, player.volume, player.muted, player.loop], [false, 0, 1, false, false]);
			player.remove();
		},
		'plays, and the time goes on': async () => {
			const player = createAudioPlayer(tone);
			await until('loading', () => player.isLoaded);
			player.play();
			await until('playing', () => player.playing);
			// The time comes twice a second, and the first sound can take a moment on a cold start.
			await until('the time to go on', () => player.currentTime >= 0.3, 2000);
			player.pause();
			await until('the pause', () => !player.playing);
			player.remove();
		},
		'seeks, then ends once': async () => {
			const player = createAudioPlayer(tone);
			const ends: AudioStatus[] = [];
			const listening = player.addListener('playbackStatusUpdate', (status) => {
				if (status.didJustFinish) ends.push(status);
			});
			await until('loading', () => player.isLoaded);
			await player.seekTo(2.5);
			near(player.currentTime, 2.5, 0.05);
			player.play();
			await until('the end', () => ends.length > 0, 3000);
			await sleep(300);
			equal([ends.length, player.playing], [1, false]);
			listening.remove();
			player.remove();
		},
		'loops': async () => {
			const player = createAudioPlayer(tone);
			let ends = 0;
			const listening = player.addListener('playbackStatusUpdate', (status) => {
				if (status.didJustFinish) ends++;
			});
			player.loop = true;
			await until('loading', () => player.isLoaded);
			await player.seekTo(2.8);
			player.play();
			await until('a loop', () => ends > 0, 3000);
			equal([player.playing, player.loop], [true, true]);
			listening.remove();
			player.remove();
		},
		'volume, mute and speed': async () => {
			const player = createAudioPlayer(tone);
			player.volume = 0.25;
			player.muted = true;
			player.setPlaybackRate(1.5);
			equal([player.volume, player.muted, player.playbackRate], [0.25, true, 1.5]);
			player.volume = 7;
			equal(player.currentStatus.volume, 1);
			player.remove();
		},
		'a component sees the time change': async () => {
			await until('loading', () => shown.isLoaded);
			const before = renders;
			shown.play();
			await sleep(1600);
			shown.pause();
			// Twice a second, so 3 or 4, and the changes of playing.
			if (renders - before < 3) throw new Error(`the component changed ${renders - before} times`);
			if (renders - before > 8) throw new Error(`the component changed ${renders - before} times, too often`);
		},
		'sends headers': async () => {
			const open = createAudioPlayer({ uri: address('/api/audio'), headers: { 'x-key': 'open' } });
			await until('loading', () => open.isLoaded);
			near(open.duration, 3, 0.05);
			open.remove();
			const closed = createAudioPlayer(address('/api/audio'));
			await until('the error', () => closed.currentStatus.error !== null);
			closed.remove();
		},
		'tells a missing file': async () => {
			const player = createAudioPlayer(address('/media/nothing.mp3'));
			await until('the error', () => player.currentStatus.error !== null);
			equal(player.isLoaded, false);
			player.remove();
		},
		'replaces its sound': async () => {
			const player = createAudioPlayer();
			equal(player.isLoaded, false);
			player.replace(tone);
			await until('loading', () => player.isLoaded);
			player.remove();
		},
		'ends with its component': async () => {
			await until('the component', () => ownedPlayer !== undefined);
			const player = ownedPlayer as AudioPlayer;
			player.play();
			owned = false;
			await sleep(50);
			await fails(() => player.play(), /removed/);
		},
		'a removed player fails': async () => {
			const player = createAudioPlayer(tone);
			player.remove();
			player.remove();
			await fails(() => player.seekTo(1), /removed/);
		},
		'audio mode': async () => {
			await setAudioModeAsync({ interruptionMode: 'duckOthers', playsInSilentMode: true });
			await setAudioModeAsync({ interruptionMode: 'doNotMix' });
			await fails(() => setAudioModeAsync({ interruptionMode: 'loud' as never }), /interruption mode/);
		},
		'a call to the phone is quick': async () => {
			const player = createAudioPlayer(tone);
			const started = Date.now();
			for (let i = 0; i < 1000; i++) player.currentStatus;
			const each = (Date.now() - started) / 1000;
			console.info(`CHECK NOTE audio: one status call takes ${each.toFixed(3)} ms`);
			player.remove();
			if (each > 1) throw new Error(`${each} ms for one call`);
		}
	};
</script>

<Checks title="audio" {checks}>
	{#if owned}<Owned source={tone} made={(player) => (ownedPlayer = player)} />{/if}
	<Text>{shown.playing ? 'Playing' : 'Paused'} {shown.currentTime.toFixed(1)} of {shown.duration.toFixed(1)} s</Text>
	<Button variant="outline" ontap={() => (shown.playing ? shown.pause() : shown.play())}>{shown.playing ? 'Pause' : 'Play'}</Button>
	<Button variant="outline" ontap={() => shown.seekTo(0)}>Back to the start</Button>
</Checks>
