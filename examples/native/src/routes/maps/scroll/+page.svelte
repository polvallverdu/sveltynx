<!-- Maps and a web view between text, to measure how smoothly the page scrolls. ?maps=0 leaves them out. -->
<script lang="ts">
	import { page } from '$app/state';
	import { MapView } from '@sveltynx/maps';
	import { WebView } from '@sveltynx/web-view';
	import Header from '#lib/components/ui/Header.svelte';

	const count = Number(page.url.searchParams.get('maps') ?? 3);
	const web = page.url.searchParams.get('web') !== '0';
	const places = [
		{ latitude: 41.3874, longitude: 2.1686 },
		{ latitude: 48.8566, longitude: 2.3522 },
		{ latitude: 40.4168, longitude: -3.7038 }
	];
	const words = 'A paragraph of text, so that the page is long and has to scroll. '.repeat(6);
</script>

<view class="flex h-full flex-col">
	<Header title="maps scroll" back="/maps" />
	<scroll-view scroll-orientation="vertical" class="flex-1">
		<view class="flex flex-col gap-4 p-4">
			{#each Array.from({ length: 12 }, (_, index) => index) as index (index)}
				<text class="text-foreground">{index}. {words}</text>
				{#if index % 4 === 1 && index / 4 < count}
					<MapView
						class="h-56 w-full rounded-xl"
						cameraPosition={{ coordinates: places[Math.floor(index / 4)], zoom: 11 }}
						markers={[{ coordinates: places[Math.floor(index / 4)], title: 'Here' }]}
					/>
				{/if}
				{#if index === 6 && web}
					<WebView class="h-56 w-full rounded-xl" source={{ html: `<body style="font:16px sans-serif"><h2>A web view</h2><p>${words}</p></body>` }} />
				{/if}
			{/each}
		</view>
	</scroll-view>
</view>
