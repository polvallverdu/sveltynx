<script lang="ts">
	import { Icon, List } from '@sveltynx/kit/components';
	import Header from '#lib/components/ui/Header.svelte';
	import Search from '#lib/components/ui/Search.svelte';

	const names = ['Robin', 'Blackbird', 'Wren', 'Goldfinch', 'Barn owl', 'Kingfisher', 'Swift', 'Jay'];
	const places = ['by the river', 'in the garden', 'on the roof', 'at the edge of the wood'];
	const colors = ['#c2410c', '#0f766e', '#4d7c0f', '#6d28d9'];
	const star = ['M12 3l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1-5.4-3-5.4 3 1.1-6.1L3.2 9.4l6.1-.8z'];

	const birds = Array.from({ length: 1000 }, (_, index) => ({
		id: index + 1,
		name: names[index % names.length]!,
		place: `Seen ${places[index % places.length]}`,
		color: colors[index % colors.length]!
	}));

	let query = $state('');
	let starred = $state<Record<number, boolean>>({});
	const shown = $derived(
		birds.filter(({ name }) => name.toLowerCase().includes(query.trim().toLowerCase()))
	);
</script>

<!-- 1,000 rows. Scroll, search, and tap a row to give it a star. -->
<view class="flex h-full flex-col">
	<Header title="Birds" />
	<view class="px-4 pb-3"><Search placeholder="Search 1,000 birds" bind:value={query} /></view>
	<List items={shown} class="flex-1" estimatedHeight={68}>
		{#snippet row(bird)}
			<view
				class="flex flex-row items-center gap-3 border-b border-border px-4 py-3 active:bg-accent"
				ontap={() => (starred[bird.id] = !starred[bird.id])}
			>
				<view
					class="flex h-11 w-11 items-center justify-center rounded-full"
					style="background-color: {bird.color}"
				>
					<text class="text-base font-semibold" style="color: #ffffff">{bird.name[0]}</text>
				</view>
				<view class="flex flex-1 flex-col">
					<text class="text-base font-medium text-foreground">{bird.name} {bird.id}</text>
					<text class="text-sm text-muted-foreground">{bird.place}</text>
				</view>
				<Icon path={star} class={starred[bird.id] ? 'text-primary' : 'text-input'} />
			</view>
		{/snippet}
	</List>
	{#if !shown.length}
		<text class="p-8 text-center text-base text-muted-foreground">No bird is called "{query}"</text>
	{/if}
</view>
