<script lang="ts">
	import { device } from 'sveltynx/device';
	import { Button, getDrawer, Header, ScrollView, Segments, Text, View } from '@sveltynx/kit/components';
	import { useVideoPlayer, VideoView } from '@sveltynx/video';
	import { ImmersiveImage, ImmersiveVideo, Panel, type Projection, type Stereo, xr } from '@sveltynx/xr';
	import Card from '#lib/components/ui/Card.svelte';
	import { menu } from '#lib/icons.ts';
	// Test patterns that `scripts/xr-media.sh` makes. Each eye says which it is.
	import film180 from '#lib/assets/xr/film-180-side-by-side.mp4';
	import film360 from '#lib/assets/xr/film-360-mono.mp4';
	import subtitles from '#lib/assets/xr/film.vtt?url';
	import picture180 from '#lib/assets/xr/pattern-180-side-by-side.jpg';
	import picture360 from '#lib/assets/xr/pattern-360-mono.jpg';
	import picture360tb from '#lib/assets/xr/pattern-360-top-bottom.jpg';
	import pictureFlat from '#lib/assets/xr/pattern-flat.jpg';

	const drawer = device.platform === 'desktop' ? undefined : getDrawer();

	interface Media {
		value: string;
		label: string;
		src: string;
		projection: Projection;
		stereo: Stereo;
	}

	const pictures: Media[] = [
		{ value: '360', label: '360°', src: picture360, projection: '360', stereo: 'mono' },
		{ value: '360tb', label: '360° 3D', src: picture360tb, projection: '360', stereo: 'top-bottom' },
		{ value: '180', label: '180° 3D', src: picture180, projection: '180', stereo: 'side-by-side' },
		{ value: 'flat', label: 'Flat', src: pictureFlat, projection: 'flat', stereo: 'mono' }
	];
	const films: Media[] = [
		{ value: '360', label: '360°', src: film360, projection: '360', stereo: 'mono' },
		{ value: '180', label: '180° 3D', src: film180, projection: '180', stereo: 'side-by-side' },
		{ value: 'flat', label: 'Flat 3D', src: film180, projection: 'flat', stereo: 'side-by-side' }
	];

	let pictureChoice = $state('360');
	let filmChoice = $state('360');
	let pictureOpen = $state(false);
	let filmOpen = $state(false);
	let error = $state('');
	let taps = $state(0);
	const picture = $derived(pictures.find((one) => one.value === pictureChoice) ?? pictures[0]!);
	const film = $derived(films.find((one) => one.value === filmChoice) ?? films[0]!);

	const source = (uri: string) => ({
		uri,
		subtitles: [{ uri: subtitles, language: 'en', label: 'English' }]
	});
	const player = useVideoPlayer(source(film360), (player) => {
		player.loop = true;
		player.muted = true;
	});
	let shownFilm = film360;
	$effect(() => {
		if (film.src === shownFilm) return;
		shownFilm = film.src;
		player.replace(source(film.src));
	});
</script>

<View class="flex h-full flex-col">
	<Header
		title="Immersive"
		leadingItems={drawer ? [{ label: 'Menu', icon: menu, systemImage: 'line.3.horizontal', onPress: () => (drawer.open = true) }] : []}
	/>
	<ScrollView class="flex-1">
		<View class="mx-auto flex w-full max-w-5xl flex-col gap-4 p-4 md:grid md:grid-cols-2 md:p-8">
			<Card
				title="Where it shows"
				description={xr.isSupported
					? 'Around you, in the immersive space'
					: 'Over the screen: drag to look around, pinch to zoom'}
			>
				<Text class="mt-2 text-sm text-muted-foreground">
					{xr.isImmersive ? 'Showing now' : 'Nothing shown'}
				</Text>
				{#if error}
					<Text class="mt-2 text-sm text-destructive">{error}</Text>
				{/if}
			</Card>
			<Card title="Picture" description="{picture.projection}, {picture.stereo}">
				<Segments class="mt-3" items={pictures} value={pictureChoice} onchange={(value) => (pictureChoice = value)} />
				<Button class="mt-3" ontap={() => (pictureOpen = true)}>Show around me</Button>
			</Card>
			<Card title="Film" description="The same player: it plays on where it was">
				<VideoView {player} class="mt-3 aspect-video w-full rounded-xl" />
				<Text class="mt-2 text-sm text-muted-foreground">
					{player.playing ? 'Playing' : 'Paused'} at {player.currentTime.toFixed(1)} s
				</Text>
				<Segments class="mt-3" items={films} value={filmChoice} onchange={(value) => (filmChoice = value)} />
				<Button
					class="mt-3"
					ontap={() => {
						player.play();
						filmOpen = true;
					}}>Play around me</Button
				>
			</Card>
			<Card title="Panel" description="On Android XR, its own panel beside the app's. Elsewhere, here.">
				<Panel width={320} height={160}>
					<View class="flex h-full flex-col justify-center gap-2 rounded-xl bg-muted p-4">
						<Text class="text-sm">Tapped {taps} times</Text>
						<Button ontap={() => taps++}>Tap</Button>
					</View>
				</Panel>
			</Card>
		</View>
	</ScrollView>
</View>

<ImmersiveImage
	src={picture.src}
	projection={picture.projection}
	stereo={picture.stereo}
	bind:open={pictureOpen}
	onerror={(failure) => (error = failure.message)}
/>
<ImmersiveVideo
	{player}
	projection={film.projection}
	stereo={film.stereo}
	bind:open={filmOpen}
	onerror={(failure) => (error = failure.message)}
/>
