<script lang="ts">
	import favicon from '../../../static/favicon.png';

	// Release builds leave code out, and Android's picture library finds some of its own by name.
	const photo = 'https://www.gstatic.com/webp/gallery/1.jpg';
	const pictures: [string, Record<string, unknown>][] = [
		['jpg', { src: photo }],
		['blurred', { src: photo, 'blur-radius': '8px' }],
		['tinted', { src: favicon, 'tint-color': '#ff0000' }],
		['webp', { src: 'https://www.gstatic.com/webp/gallery/1.webp' }],
		['clear webp', { src: 'https://www.gstatic.com/webp/gallery3/1_webp_a.webp' }]
	];
	let done = 0;
	let failed = 0;

	function report(name: string, error?: unknown) {
		if (error) failed++;
		console.log(error ? `CHECK FAIL pictures: ${name}: ${JSON.stringify(error)}` : `CHECK ok pictures: ${name}`);
		if (++done === pictures.length) console.log(`CHECK DONE pictures: ${done - failed} ok, ${failed} failed`);
	}
</script>

<view class="flex h-full flex-row flex-wrap content-start gap-3 p-4 pt-16">
	{#each pictures as [name, attributes] (name)}
		<view>
			<text>{name}</text>
			<image
				mode="aspectFit"
				class="h-24 w-32"
				onload={() => report(name)}
				onerror={(event: Event & { detail?: unknown }) => report(name, event.detail ?? 'failed')}
				{...attributes}
			/>
		</view>
	{/each}
</view>
