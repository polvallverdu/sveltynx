<script lang="ts">
	import { Image, ScrollView, Text, View } from '@sveltynx/kit/components';
	import { albums } from '#lib/music.ts';
	import type { PageProps } from './$types';

	let { params }: PageProps = $props();
	const album = $derived(albums.find(({ id }) => id === params.id) ?? albums[0]!);
</script>

<ScrollView class="h-full bg-background">
	<View style="height: var(--safe-top)" />
	<View class="flex flex-col gap-5 px-6 pt-8 pb-10">
		<Image src={album.cover} alt="" class="aspect-square w-full rounded-2xl" style="view-transition-name: cover-{album.id}" />
		<View class="flex flex-col gap-1">
			<Text class="text-3xl font-bold">{album.title}</Text>
			<Text class="text-base text-muted-foreground">{album.artist}</Text>
		</View>
		<View class="flex flex-col gap-4">
			{#each album.songs as song, index (song)}
				<View class="flex flex-row items-center gap-4">
					<Text class="w-5 text-muted-foreground">{index + 1}</Text>
					<Text class="text-base">{song}</Text>
				</View>
			{/each}
		</View>
	</View>
</ScrollView>
