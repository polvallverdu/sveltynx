<script lang="ts">
	import { List } from '@sveltynx/kit/components';
	import Header from '#lib/components/ui/Header.svelte';

	interface Item {
		id: number;
		title: string;
	}

	const make = (from: number): Item[] =>
		Array.from({ length: 50 }, (_, index) => ({ id: from + index, title: `Item ${from + index}` }));

	let items = $state<Item[]>(make(1));

	// Called when the user is near the end.
	function more() {
		if (items.length < 1000) items = [...items, ...make(items.length + 1)];
	}
</script>

<view class="flex h-full flex-col">
	<Header title="Items" />
	<List {items} class="flex-1" estimatedHeight={56} onend={more}>
		{#snippet row(item)}
			<view class="flex h-14 items-center border-b border-border px-4">
				<text class="text-base text-foreground">{item.title}</text>
			</view>
		{/snippet}
	</List>
</view>
