<script lang="ts">
	import { page } from '$app/state';
	import { List } from '@sveltynx/kit/components';
	import { createVideoPool } from '@sveltynx/video';
	import { onDestroy } from 'svelte';
	import { sharedObjectCount } from 'sveltynx/module';
	import Header from '#lib/components/ui/Header.svelte';
	import Row from './Row.svelte';

	// 50 films in a list share 3 players. Scroll it: the log tells how many players there are.
	const film = new URL('/media/film.mp4', page.url.href).href;
	const rows = Array.from({ length: 50 }, (_, index) => ({ id: index, uri: `${film}?row=${index}` }));
	const pool = createVideoPool(3);
	const before = sharedObjectCount();
	let most = 0;
	const counted = (shown: number) => {
		const players = sharedObjectCount() - before;
		most = Math.max(most, players);
		console.info(`CHECK NOTE video-list: ${shown} rows held, ${pool.playerCount} players in the pool, ${players} on the phone, ${most} at most`);
	};
	let shown = 0;
	onDestroy(() => pool.release());
</script>

<view class="flex h-full flex-col">
	<Header title="video list" back="/video" />
	<List items={rows} class="flex-1" estimatedHeight={220}>
		{#snippet row(item)}
			<Row
				{pool}
				{item}
				onshown={(isShown) => {
					shown += isShown ? 1 : -1;
					counted(shown);
				}}
			/>
		{/snippet}
	</List>
</view>
