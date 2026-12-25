<script lang="ts">
	import { Icon, Image, ScrollView, Text, View } from '@sveltynx/kit/components';
	import { albums } from '#lib/music.ts';

	const lens = 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16ZM21 21l-4.35-4.35';
	let words = $state('');
	const found = $derived(
		albums.filter(({ title, artist }) => `${title} ${artist}`.toLowerCase().includes(words.trim().toLowerCase()))
	);
</script>

<!-- svelte-ignore a11y_autofocus -->
<View class="flex h-full flex-col bg-background">
	<View style="height: var(--safe-top)" />
	<View class="flex flex-row items-center gap-4 px-4 pb-3 pt-3">
		<View class="flex h-12 min-w-0 flex-1 flex-row items-center gap-3 rounded-xl bg-secondary px-4" style="view-transition-name: search">
			<Icon path={lens} class="size-5 text-muted-foreground" />
			<input class="h-12 min-w-0 flex-1 text-base" placeholder="Songs, albums, artists" aria-label="Search" autofocus style="outline: none" bind:value={words} />
		</View>
		<a href="/music"><Text class="text-base font-semibold">Cancel</Text></a>
	</View>
	<ScrollView class="min-h-0 flex-1">
		<View class="flex flex-col gap-4 px-4 py-2">
			{#each found as { id, title, artist, cover } (id)}
				<a href="/music/album/{id}" class="flex flex-row items-center gap-3">
					<Image src={cover} alt="" class="size-14 rounded-lg" style="view-transition-name: cover-{id}" />
					<View class="flex min-w-0 flex-1 flex-col">
						<Text class="text-base font-semibold" maxLines={1}>{title}</Text>
						<Text class="text-sm text-muted-foreground" maxLines={1}>{artist}</Text>
					</View>
				</a>
			{:else}
				<Text class="text-muted-foreground">Nothing found</Text>
			{/each}
		</View>
	</ScrollView>
</View>
