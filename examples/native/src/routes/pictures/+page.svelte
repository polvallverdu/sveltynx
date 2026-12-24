<script lang="ts">
	import { type ComponentProps, onMount } from 'svelte';
	import { Image, Text, View } from '@sveltynx/kit/components';
	import favicon from '../../../static/favicon.png';
	import movingGif from './moving/moving.gif';
	import movingWebp from './moving/moving.webp';
	import movingLossless from './moving/moving-lossless.webp';

	// Release builds leave code out, and Android's picture library finds some of its own by name.
	const photo = 'https://www.gstatic.com/webp/gallery/1.jpg';
	const pictures: [string, ComponentProps<typeof Image>][] = [
		['jpg', { src: photo }],
		['png', { src: favicon }],
		['blurred', { src: photo, blurRadius: '8px' }],
		['tinted', { src: favicon, tintColor: '#ff0000' }],
		['webp', { src: 'https://www.gstatic.com/webp/gallery/1.webp' }],
		['clear webp', { src: 'https://www.gstatic.com/webp/gallery3/1_webp_a.webp' }]
	];
	// Pictures that move: each one has to load and then start to play.
	const moving: [string, string][] = [
		['gif', movingGif],
		['moving webp', movingWebp],
		['lossless moving webp', movingLossless],
		['gif from the web', 'https://upload.wikimedia.org/wikipedia/commons/d/d3/Newtons_cradle_animation_book_2.gif'],
		['moving webp from the web', 'https://www.gstatic.com/webp/animated/1.webp']
	];
	const expected = pictures.length + moving.length * 2 + 2;
	let done = 0;
	let failed = 0;

	// One that the server shows only with a cookie, which `fetch` got. After signing out it is gone
	// from what the phone keeps.
	const personal = '/api/picture?of=ana';
	let shown = $state<'signed in' | 'signed out'>();
	const sign = (show: boolean) =>
		fetch('/api/picture', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ show })
		});
	onMount(async () => {
		await sign(true);
		shown = 'signed in';
	});
	async function signOut() {
		report('with a cookie');
		await sign(false);
		shown = 'signed out';
	}

	function report(name: string, error?: unknown) {
		if (error) failed++;
		console.log(error ? `CHECK FAIL pictures: ${name}: ${JSON.stringify(error)}` : `CHECK ok pictures: ${name}`);
		if (++done === expected) console.log(`CHECK DONE pictures: ${done - failed} ok, ${failed} failed`);
	}
</script>

<View class="flex h-full flex-row flex-wrap content-start gap-3 p-4 pt-16">
	{#each pictures as [name, attributes] (name)}
		<View>
			<Text>{name}</Text>
			<Image
				mode="aspectFit"
				class="h-24 w-32"
				onload={() => report(name)}
				onerror={(event) => report(name, event.detail ?? 'failed')}
				{...attributes}
			/>
		</View>
	{/each}
	{#if shown === 'signed in'}
		<Image src={personal} class="h-24 w-32" onload={signOut} onerror={(event) => {
			report('with a cookie', event.detail ?? 'failed');
			report('without the cookie', 'not tried');
		}} />
	{:else if shown}
		<Image src={personal} class="h-24 w-32" onload={() => report('without the cookie', 'it shows')} onerror={() => report('without the cookie')} />
	{/if}
	{#each moving as [name, src] (name)}
		<View>
			<Text>{name}</Text>
			<Image
				{src}
				mode="aspectFit"
				class="h-24 w-32"
				onload={() => report(name)}
				onerror={(event) => {
					report(name, event.detail ?? 'failed');
					report(`${name} plays`, 'it did not load');
				}}
				onstartplay={() => report(`${name} plays`)}
			/>
		</View>
	{/each}
</View>
