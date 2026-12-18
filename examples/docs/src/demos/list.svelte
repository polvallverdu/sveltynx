<script lang="ts">
	import { List } from '@sveltynx/kit/components';
	import Header from '#lib/components/ui/Header.svelte';

	const items = Array.from({ length: 1000 }, (_, index) => ({
		id: index + 1,
		title: `Note ${index + 1}`,
		preview: 'It has a few lines, so there is something to read.'
	}));
</script>

<view class="flex h-full flex-col">
	<Header title="Notes" />
	<List {items} class="flex-1" estimatedHeight={70}>
		{#snippet row(item)}
			<view class="flex flex-col border-b border-border px-4 py-3">
				<text class="text-base font-medium text-foreground">{item.title}</text>
				<text class="text-sm text-muted-foreground">{item.preview}</text>
			</view>
		{/snippet}
	</List>
</view>
