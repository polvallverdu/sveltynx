<!-- What two pages have in common moves from one to the other: the search field, and the covers. -->
<script lang="ts">
	import { Icon, Image, ScrollView, Text, View } from '@sveltynx/kit/components';
	import { albums } from '#lib/music.ts';

	const lens = 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16ZM21 21l-4.35-4.35';
</script>

<ScrollView class="h-full bg-background">
	<View style="height: var(--safe-top)" />
	<View class="flex flex-col gap-5 px-4 pt-6 pb-10">
		<Text class="text-3xl font-bold">Good evening</Text>
		<a href="/music/search" class="flex h-12 flex-row items-center gap-3 rounded-xl bg-secondary px-4" style="view-transition-name: search">
			<Icon path={lens} class="size-5 text-muted-foreground" />
			<Text class="text-base text-muted-foreground">Songs, albums, artists</Text>
		</a>
		<View class="flex flex-row flex-wrap justify-between gap-y-5">
			{#each albums as { id, title, artist, cover } (id)}
				<a href="/music/album/{id}" class="flex w-[48%] flex-col gap-2">
					<Image src={cover} alt="" class="aspect-square w-full rounded-xl" style="view-transition-name: cover-{id}" />
					<View class="flex flex-col">
						<Text class="text-base font-semibold" maxLines={1}>{title}</Text>
						<Text class="text-sm text-muted-foreground" maxLines={1}>{artist}</Text>
					</View>
				</a>
			{/each}
		</View>
	</View>
</ScrollView>
