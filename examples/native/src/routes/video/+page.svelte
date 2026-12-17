<script lang="ts">
	import { page } from '$app/state';
	import { createVideoPlayer, useVideoPlayer, type VideoPlayer, VideoView } from '@sveltynx/video';
	import { equal, fails } from '#lib/checks.ts';
	import Button from '#lib/components/ui/Button.svelte';
	import Checks from '#lib/Checks.svelte';

	// scripts/make-film.sh makes the film: each second has its colour and number, second 5 is cyan.
	const address = (path: string) => new URL(path, page.url.href).href;
	const film = address('/media/film.mp4');
	const stream = address('/media/film/index.m3u8');
	const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
	async function until(what: string, ready: () => boolean, ms = 8000) {
		for (const started = Date.now(); !ready(); await sleep(20)) {
			if (Date.now() - started > ms) throw new Error(`waited ${ms} ms for ${what}`);
		}
	}
	const near = (found: number, wanted: number, by: number) => {
		if (Math.abs(found - wanted) > by) throw new Error(`found ${found}, wanted ${wanted} ± ${by}`);
	};
	const ready = (player: VideoPlayer) => until('loading', () => player.status === 'readyToPlay');

	// What the screen shows, for a screenshot: second 5 on both kinds of surface, side by side and
	// with rounded corners, and the stream with its subtitles.
	const atFive = (player: VideoPlayer) => {
		player.muted = true;
		player.currentTime = 5.5;
	};
	const texture = useVideoPlayer(film, atFive);
	const surface = useVideoPlayer(film, atFive);
	const captioned = useVideoPlayer(stream, atFive);
	let faded = $state(false);
	let frames = $state(0);

	const checks = {
		'an MP4 loads and knows its length': async () => {
			const player = createVideoPlayer(film);
			await ready(player);
			near(player.duration, 12, 0.1);
			equal([player.playing, player.currentTime, player.volume, player.muted, player.loop], [false, 0, 1, false, false]);
			player.release();
		},
		'plays, and the time goes on': async () => {
			const player = createVideoPlayer(film);
			player.muted = true;
			await ready(player);
			player.play();
			await until('playing', () => player.playing);
			await until('the time to go on', () => player.currentTime >= 0.5, 3000);
			player.pause();
			await until('the pause', () => !player.playing);
			player.release();
		},
		'seeks, and ends once': async () => {
			const player = createVideoPlayer(film);
			player.muted = true;
			let ends = 0;
			const listening = player.addListener('playToEnd', () => ends++);
			await ready(player);
			player.currentTime = 11.5;
			await until('the seek', () => Math.abs(player.currentTime - 11.5) < 0.1);
			player.play();
			await until('the end', () => ends > 0, 3000);
			await sleep(300);
			equal([ends, player.playing], [1, false]);
			listening.remove();
			player.release();
		},
		'a component reads its values as they change': async () => {
			const player = createVideoPlayer(film);
			player.muted = true;
			const seen: string[] = [];
			const stop = $effect.root(() => {
				$effect(() => {
					seen.push(`${player.status} ${player.playing}`);
				});
			});
			await until('loading', () => seen.at(-1) === 'readyToPlay false');
			player.play();
			await until('playing', () => seen.at(-1) === 'readyToPlay true');
			player.pause();
			await until('the pause', () => seen.at(-1) === 'readyToPlay false');
			stop();
			player.release();
		},
		'events have the names of expo-video': async () => {
			const player = createVideoPlayer(null);
			const events: string[] = [];
			const listening = [
				player.addListener('statusChange', ({ status }) => events.push(status)),
				player.addListener('sourceChange', ({ source }) => events.push(`source ${source ? 'film' : 'none'}`)),
				player.addListener('playingChange', ({ isPlaying }) => events.push(`playing ${isPlaying}`)),
				player.addListener('mutedChange', ({ muted }) => events.push(`muted ${muted}`))
			];
			player.replace(film);
			await ready(player);
			player.play();
			await until('playing', () => player.playing);
			player.pause();
			await until('the pause', () => !player.playing);
			player.muted = true;
			await until('muted', () => events.includes('muted true'), 1000);
			for (const subscription of listening) subscription.remove();
			equal(events.filter((event) => event !== 'loading'), ['source film', 'readyToPlay', 'playing true', 'playing false', 'muted true']);
			player.release();
		},
		'volume, rate and loop are kept': async () => {
			const player = createVideoPlayer(film);
			player.volume = 0.25;
			player.playbackRate = 1.5;
			player.loop = true;
			player.muted = true;
			await ready(player);
			equal([player.volume, player.playbackRate, player.loop, player.muted], [0.25, 1.5, true, true]);
			player.volume = 7;
			equal(player.volume, 1);
			player.release();
		},
		'a stream has its subtitles, which can be shown and hidden': async () => {
			const player = createVideoPlayer(stream);
			await ready(player);
			await until('the subtitles', () => player.availableSubtitleTracks.length > 0);
			const [track] = player.availableSubtitleTracks;
			equal([player.availableSubtitleTracks.length, track?.language], [1, 'en']);
			player.subtitleTrack = track ?? null;
			await until('the subtitles to show', () => player.subtitleTrack?.id === track?.id);
			player.subtitleTrack = null;
			await until('the subtitles to hide', () => player.subtitleTrack === null);
			player.release();
		},
		'a missing film fails with an error': async () => {
			const player = createVideoPlayer(address('/media/nothing.mp4'));
			await until('the error', () => player.status === 'error');
			if (!player.error?.message) throw new Error('no message');
			player.release();
		},
		'a released player says so': async () => {
			const player = createVideoPlayer(film);
			player.release();
			await fails(() => player.play(), /released/i);
		},
		'the views show their first picture': async () => {
			await until('both views to show a picture', () => frames >= 2);
			captioned.subtitleTrack = captioned.availableSubtitleTracks[0] ?? null;
		}
	};
</script>

<Checks title="video" {checks}>
	<view class="flex flex-row gap-3">
		<VideoView
			player={texture}
			nativeControls={false}
			contentFit="cover"
			class="h-40 flex-1 rounded-3xl"
			onfirstframerender={() => frames++}
		/>
		<VideoView
			player={surface}
			surfaceType="surfaceView"
			nativeControls={false}
			contentFit="cover"
			class="h-40 flex-1 rounded-3xl"
			onfirstframerender={() => frames++}
		/>
	</view>
	<view class="transition-opacity duration-1000 {faded ? 'opacity-20' : 'opacity-100'}">
		<VideoView player={captioned} class="aspect-video w-full" />
	</view>
	<view class="flex flex-row gap-3">
		<Button variant="outline" ontap={() => (faded = !faded)}>{faded ? 'Show' : 'Fade'}</Button>
		<Button variant="outline" ontap={() => (captioned.playing ? captioned.pause() : captioned.play())}>
			{captioned.playing ? 'Pause' : 'Play'}
		</Button>
		<text>{captioned.currentTime.toFixed(1)} s</text>
	</view>
</Checks>
