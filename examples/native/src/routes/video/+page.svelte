<script lang="ts">
	import { page } from '$app/state';
	import {
		createVideoPlayer,
		getCurrentVideoCacheSize,
		isPictureInPictureSupported,
		useVideoPlayer,
		type VideoPlayer,
		VideoView
	} from '@sveltynx/video';
	import { device } from 'sveltynx/device';
	import { equal, fails } from '#lib/checks.ts';
	import { Button, Text, View } from '@sveltynx/kit/components';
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
	const widevineLicence = 'https://proxy.uat.widevine.com/proxy?video_id=2015_tears&provider=widevine_test';
	const protectedFilm = (licenseServer: string) => ({
		uri: 'https://storage.googleapis.com/wvmedia/cenc/h264/tears/tears.mpd',
		contentType: 'dash' as const,
		drm: { type: 'widevine' as const, licenseServer }
	});
	const ready = (player: VideoPlayer) => until('loading', () => player.status === 'readyToPlay');

	// What the screen shows, for a screenshot: second 5 on both kinds of surface, side by side and
	// with rounded corners, and the stream with its subtitles.
	const atFive = (player: VideoPlayer) => {
		player.muted = true;
		player.currentTime = 5.5;
	};
	const outside = { uri: address('/media/film.vtt'), language: 'en', label: 'English' };
	const texture = useVideoPlayer({ uri: film, subtitles: [outside] }, atFive);
	const surface = useVideoPlayer(film, atFive);
	const captioned = useVideoPlayer(stream, atFive);
	// What somebody chooses in the controls comes as an event too.
	let speed = $state(1);
	captioned.addListener('playbackRateChange', ({ playbackRate }) => (speed = playbackRate));
	captioned.addListener('subtitleTrackChange', ({ subtitleTrack }) =>
		console.info(`CHECK NOTE video: subtitles ${subtitleTrack?.label ?? 'off'}`)
	);
	let faded = $state(false);
	let big: ReturnType<typeof VideoView> | undefined = $state();
	const shownEvents: string[] = [];
	let frames = $state(0);
	let bigFrames = 0;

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
		'a stream has its qualities, and plays the one chosen': async () => {
			const player = createVideoPlayer(address('/media/film/qualities.m3u8'));
			player.muted = true;
			const told: (number | undefined)[] = [];
			player.addListener('videoTrackChange', ({ videoTrack }) => told.push(videoTrack?.size.height));
			await ready(player);
			await until('the qualities', () => player.availableVideoTracks.length === 2);
			const small = player.availableVideoTracks.find(({ size }) => size.height === 90) ?? null;
			equal([small?.size, small?.peakBitrate, small?.mimeType, small?.url?.endsWith('/low.m3u8')], [{ width: 160, height: 90 }, 110000, 'video/avc', true]);
			equal(player.preferredVideoTrack, null);
			player.preferredVideoTrack = small;
			equal(player.preferredVideoTrack?.id, small?.id);
			player.play();
			await until('the small picture', () => player.videoTrack?.size.height === 90);
			player.preferredVideoTrack = player.availableVideoTracks.find(({ size }) => size.height === 180) ?? null;
			await until('the large picture', () => player.videoTrack?.size.height === 180);
			equal(told.slice(-2), [90, 180]);
			player.preferredVideoTrack = null;
			equal(player.preferredVideoTrack, null);
			player.release();
		},
		'a limit of the size keeps the larger qualities out': async () => {
			const player = createVideoPlayer(null);
			player.muted = true;
			player.maxResolution = { width: 160, height: 90 };
			const heights: (number | undefined)[] = [];
			player.addListener('videoTrackChange', ({ videoTrack }) => heights.push(videoTrack?.size.height));
			player.replace(address('/media/film/qualities.m3u8'));
			await ready(player);
			player.play();
			await until('the time to go on', () => player.currentTime >= 3, 8000);
			equal([player.maxResolution, player.videoTrack?.size.height], [{ width: 160, height: 90 }, 90]);
			if (heights.includes(180)) throw new Error(`it played ${heights}`);
			player.maxResolution = null;
			equal(player.maxResolution, null);
			player.release();
		},
		'subtitles from a file of their own': async () => {
			const player = createVideoPlayer({ uri: film, subtitles: [outside] });
			await ready(player);
			await until('the file', () => player.availableSubtitleTracks.some((track) => track.label === 'English'));
			const track = player.availableSubtitleTracks.find((track) => track.label === 'English') ?? null;
			equal(track?.language, 'en');
			player.subtitleTrack = track;
			await until('the file to show', () => player.subtitleTrack?.label === 'English');
			player.subtitleTrack = null;
			await until('the file to hide', () => player.subtitleTrack === null);
			player.release();
		},
		'a missing film fails with an error': async () => {
			const player = createVideoPlayer(address('/media/nothing.mp4'));
			await until('the error', () => player.status === 'error');
			if (!player.error?.message) throw new Error('no message');
			player.release();
		},
		'a missing stream fails with an error': async () => {
			const player = createVideoPlayer(address('/media/nothing.m3u8'));
			await until('the error', () => player.status === 'error', 20000);
			if (!player.error?.message) throw new Error('no message');
			player.release();
		},
		// Google's test film and licence for Widevine; the browser and iOS play other systems.
		'a Widevine film plays with its licence': async () => {
			if (device.platform !== 'android') return;
			const player = createVideoPlayer(protectedFilm(widevineLicence));
			try {
				player.muted = true;
				// The first time, the phone fetches its own Widevine certificate too.
				await until('loading', () => player.status === 'readyToPlay' || player.status === 'error', 40000);
				if (player.error) throw new Error(player.error.message);
				player.play();
				await until('the time to go on', () => player.currentTime >= 1, 15000);
			} finally {
				player.release();
			}
		},
		'a Widevine film without its licence fails with an error': async () => {
			if (device.platform !== 'android') return;
			const player = createVideoPlayer(protectedFilm(address('/media/no-licence')));
			try {
				player.muted = true;
				// It loads what it can without the licence, and fails when it needs the key.
				player.play();
				await until('the error', () => player.status === 'error', 40000).catch((error) => {
					throw new Error(`${error.message}, and it is ${player.status}`);
				});
				if (!player.error?.message) throw new Error('no message');
			} finally {
				player.release();
			}
		},
		'a released player says so': async () => {
			const player = createVideoPlayer(film);
			player.release();
			await fails(() => player.play(), /released/i);
		},
		'the views show their first picture': async () => {
			await until('both views to show a picture', () => frames >= 2);
			captioned.subtitleTrack = captioned.availableSubtitleTracks[0] ?? null;
			texture.subtitleTrack = texture.availableSubtitleTracks.find((track) => track.label === 'English') ?? null;
		},
		'full screen and back, and the film goes on without a jump': async () => {
			// A browser goes full screen only after a tap, so the check is the phone's.
			if (device.platform === 'web') return;
			captioned.play();
			await until('playing', () => captioned.playing);
			const before = captioned.currentTime;
			await big?.enterFullscreen();
			await until('full screen', () => shownEvents.includes('fullscreenenter'), 2000);
			await sleep(1500);
			const inside = captioned.currentTime;
			await big?.exitFullscreen();
			await until('back', () => shownEvents.includes('fullscreenexit'), 2000);
			await sleep(500);
			const after = captioned.currentTime;
			captioned.pause();
			equal(captioned.status, 'readyToPlay');
			if (!(inside > before + 1 && after > inside + 0.1)) throw new Error(`times ${before}, ${inside}, ${after}`);
			console.info(`CHECK NOTE video: ${before.toFixed(2)} s before, ${inside.toFixed(2)} s full screen, ${after.toFixed(2)} s after`);
		},
		'a film at its end keeps its last picture in another view': async () => {
			if (device.platform === 'web') return;
			let ends = 0;
			const listening = captioned.addListener('playToEnd', () => ends++);
			captioned.currentTime = 11.7;
			captioned.play();
			await until('the end', () => ends > 0, 4000);
			const pictures = bigFrames;
			await big?.enterFullscreen();
			await until('the picture full screen', () => bigFrames > pictures, 3000);
			await big?.exitFullscreen();
			await until('the picture back', () => bigFrames > pictures + 1, 3000);
			await sleep(500);
			equal([ends, captioned.playing, captioned.status, Math.round(captioned.currentTime)], [1, false, 'readyToPlay', 12]);
			captioned.play();
			await until('the start', () => captioned.playing && captioned.currentTime < 2, 3000);
			captioned.pause();
			equal(ends, 1);
			listening.remove();
			captioned.currentTime = 5.5;
		},
		'a cached film plays again without the network': async () => {
			// The browser keeps its own cache.
			if (device.platform === 'web') return;
			const name = String(Date.now());
			const uri = address(`/api/film?name=${name}`);
			const first = createVideoPlayer({ uri, useCaching: true });
			await ready(first);
			await until('the whole film', () => first.bufferedPosition >= 11.9);
			first.release();
			await fetch(uri, { method: 'POST' });
			const uncached = createVideoPlayer(uri);
			await until('the error without the cache', () => uncached.status === 'error');
			uncached.release();
			const again = createVideoPlayer({ uri, useCaching: true });
			again.muted = true;
			await ready(again);
			again.currentTime = 10;
			again.play();
			await until('the end', () => again.currentTime >= 11.5, 4000);
			equal(again.error, null);
			again.release();
			if (!(getCurrentVideoCacheSize() > 100_000)) throw new Error(`the cache has ${getCurrentVideoCacheSize()} bytes`);
		},
		'picture in picture is there on Android': async () => {
			if (device.platform !== 'android') return;
			equal(isPictureInPictureSupported(), true);
		}
	};
</script>

<Checks title="video" {checks}>
	<View class="flex flex-row gap-3">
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
	</View>
	<View class="transition-opacity duration-1000 {faded ? 'opacity-20' : 'opacity-100'}">
		<VideoView
			bind:this={big}
			player={captioned}
			onfirstframerender={() => bigFrames++}
			class="aspect-video w-full"
			onfullscreenenter={() => shownEvents.push('fullscreenenter')}
			onfullscreenexit={() => shownEvents.push('fullscreenexit')}
			onpictureinpicturestart={() => shownEvents.push('pictureinpicturestart')}
			onpictureinpicturestop={() => shownEvents.push('pictureinpicturestop')}
		/>
	</View>
	<!-- Five buttons do not fit in one line on a phone. -->
	<View class="flex flex-row flex-wrap items-center gap-3">
		<Button variant="outline" ontap={() => (faded = !faded)}>{faded ? 'Show' : 'Fade'}</Button>
		<Button variant="outline" ontap={() => (captioned.playing ? captioned.pause() : captioned.play())}>
			{captioned.playing ? 'Pause' : 'Play'}
		</Button>
		<Button variant="outline" ontap={() => big?.enterFullscreen()}>Full</Button>
		<Button variant="outline" ontap={() => big?.startPictureInPicture()}>PiP</Button>
		<Button variant="outline" href="/video-list">List</Button>
		<Text>{captioned.currentTime.toFixed(1)} s at {speed}×</Text>
	</View>
</Checks>
