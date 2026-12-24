<script lang="ts">
	import { page } from '$app/state';
	import { type AudioPlayer, createAudioPlayer, createAudioPlaylist, getActivePlayer, setAudioModeAsync } from '@sveltynx/audio';
	import { equal, fails } from '#lib/checks.ts';
	import { Button, Text } from '@sveltynx/kit/components';
	import Checks from '#lib/Checks.svelte';
	import { device } from 'sveltynx/device';

	const address = (path: string) => new URL(path, page.url.href).href;
	const tone = address('/media/tone.mp3');
	const short = address('/media/short.mp3');
	const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
	async function until(what: string, ready: () => boolean, ms = 5000) {
		for (const started = Date.now(); !ready(); await sleep(20)) {
			if (Date.now() - started > ms) throw new Error(`waited ${ms} ms for ${what}`);
		}
	}
	// An app without media.backgroundPlayback has no lock screen, and says so.
	let background = true;
	let shown: AudioPlayer | undefined = $state();

	const checks = {
		'a list knows its sounds': async () => {
			const list = createAudioPlaylist({ sources: [tone, short] });
			await until('loading', () => list.isLoaded);
			equal([list.trackCount, list.currentIndex, list.loop], [2, 0, 'none']);
			list.next();
			equal(list.currentIndex, 1);
			list.previous();
			equal(list.currentIndex, 0);
			list.skipTo(1);
			equal(list.currentIndex, 1);
			list.skipTo(7);
			equal(list.currentIndex, 1);
			list.destroy();
		},
		'adds, inserts and takes out': async () => {
			const list = createAudioPlaylist();
			equal([list.trackCount, list.currentIndex], [0, -1]);
			list.add(short);
			list.add(tone);
			list.insert(short, 0);
			equal(list.trackCount, 3);
			list.remove(0);
			equal(list.trackCount, 2);
			list.clear();
			equal([list.trackCount, list.currentIndex], [0, -1]);
			list.destroy();
		},
		'plays on to the next sound': async () => {
			const list = createAudioPlaylist({ sources: [short, short] });
			const changes: number[] = [];
			const listening = list.addListener('trackChanged', ({ currentIndex }) => changes.push(currentIndex));
			await until('loading', () => list.isLoaded);
			list.play();
			await until('the next sound', () => changes.length > 0, 3000);
			equal([changes[0], list.playing], [1, true]);
			await until('the end', () => !list.playing, 3000);
			listening.remove();
			list.destroy();
		},
		'loops the whole list': async () => {
			const list = createAudioPlaylist({ sources: [short, short], loop: 'all' });
			const changes: number[] = [];
			const listening = list.addListener('trackChanged', ({ currentIndex }) => changes.push(currentIndex));
			await until('loading', () => list.isLoaded);
			list.play();
			await until('going round', () => changes.length >= 2, 4000);
			equal(changes.slice(0, 2), [1, 0]);
			listening.remove();
			list.destroy();
		},
		'the lock screen': async () => {
			const player = createAudioPlayer(tone);
			try {
				player.setActiveForLockScreen(true, { title: 'Sveltynx tone', artist: 'Checks' }, { showSeekForward: true });
			} catch (error) {
				if (!/backgroundPlayback/.test(String(error))) throw error;
				background = false;
				player.remove();
				console.info('CHECK NOTE playlist: this app has no backgroundPlayback, and says so');
				return;
			}
			// A website's player ends with its page, so it has none to give back.
			equal(getActivePlayer()?.id, device.platform === 'web' ? undefined : player.id);
			player.updateLockScreenMetadata({ title: 'Sveltynx tone, again' });
			player.clearLockScreenControls();
			equal(getActivePlayer(), null);
			player.remove();
		},
		'background needs the setting': async () => {
			if (background) {
				await setAudioModeAsync({ shouldPlayInBackground: true });
				return;
			}
			await fails(() => setAudioModeAsync({ shouldPlayInBackground: true }), /backgroundPlayback/);
		},
		'a removed player leaves the lock screen': async () => {
			if (!background) return;
			const player = createAudioPlayer(tone);
			player.setActiveForLockScreen(true, { title: 'Gone' });
			player.remove();
			equal(getActivePlayer(), null);
		},
		// Left playing, for what is checked from outside: the notification, and the sound in the background.
		'plays on the lock screen': async () => {
			if (!background) return;
			showOnLockScreen();
			await until('playing', () => shown?.playing === true);
		}
	};

	// For the check from outside: it plays on the lock screen, in a loop, until it is paused there.
	function showOnLockScreen() {
		shown?.remove();
		const player = createAudioPlayer(tone);
		player.loop = true;
		player.setActiveForLockScreen(true, { title: 'Sveltynx tone', artist: 'Checks', albumTitle: 'Media' }, { showSeekForward: true, showSeekBackward: true });
		player.play();
		shown = player;
	}
</script>

<Checks title="playlist" {checks}>
	<Button variant="outline" ontap={showOnLockScreen}>Play on the lock screen</Button>
	{#if shown}<Text>{shown.playing ? 'Playing' : 'Paused'} {shown.currentTime.toFixed(1)} s</Text>{/if}
</Checks>
