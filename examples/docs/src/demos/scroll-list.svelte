<script lang="ts">
	import { Header, List, Text, View } from '@sveltynx/kit/components';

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

<View class="flex h-full flex-col">
	<Header title="Items" />
	<List {items} class="flex-1" estimatedHeight={56} onend={more}>
		{#snippet row(item)}
			<View class="flex h-14 items-center border-b border-border px-4">
				<Text class="text-base text-foreground">{item.title}</Text>
			</View>
		{/snippet}
	</List>
</View>
