<script lang="ts">
	import { Text, View } from '@sveltynx/kit/components';
	import { type VideoClaim, type VideoPool, VideoView } from '@sveltynx/video';
	import { untrack } from 'svelte';

	let {
		pool,
		item,
		onshown
	}: { pool: VideoPool; item: { id: number; uri: string }; onshown: (shown: boolean) => void } = $props();

	// The list keeps a row while it is in sight and gives it the next item as it scrolls, so a
	// row holds a player for each item it shows.
	let claim = $state.raw<VideoClaim>();
	$effect(() => {
		const uri = item.uri;
		return untrack(() => {
			const held = pool.claim(uri);
			claim = held;
			onshown(true);
			return () => {
				held.release();
				onshown(false);
			};
		});
	});
	const player = $derived(claim?.player ?? null);
	$effect(() => {
		if (!player) return;
		player.muted = true;
		player.loop = true;
		player.play();
	});
</script>

<View class="flex flex-col gap-1 px-4 py-2">
	<Text class="text-sm text-muted-foreground">Film {item.id + 1}</Text>
	{#if player}
		<VideoView {player} nativeControls={false} contentFit="cover" class="h-48 w-full rounded-xl" />
	{:else}
		<View class="flex h-48 w-full items-center justify-center rounded-xl bg-muted">
			<Text class="text-muted-foreground">Waiting for a player</Text>
		</View>
	{/if}
</View>
