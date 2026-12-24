<script lang="ts">
	import { Header, List, Text, View } from '@sveltynx/kit/components';

	const items = Array.from({ length: 1000 }, (_, index) => ({
		id: index + 1,
		title: `Note ${index + 1}`,
		preview: 'It has a few lines, so there is something to read.'
	}));
</script>

<View class="flex h-full flex-col">
	<Header title="Notes" />
	<List {items} class="flex-1" estimatedHeight={70}>
		{#snippet row(item)}
			<View class="flex flex-col border-b border-border px-4 py-3">
				<Text class="text-base font-medium text-foreground">{item.title}</Text>
				<Text class="text-sm text-muted-foreground">{item.preview}</Text>
			</View>
		{/snippet}
	</List>
</View>
