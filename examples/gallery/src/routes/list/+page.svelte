<script lang="ts">
	import { Header, List, Text, View } from '@sveltynx/kit/components';
	import { when } from '#lib/dates.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<View class="flex h-full flex-col">
	<Header title="A long list" />
	<List items={data.rows} class="flex-1" estimatedHeight={56}>
		{#snippet row(item)}
			<a
				href="/list/{item.id}"
				class="flex h-14 flex-row items-center border-b border-border px-4 hover:bg-secondary active:bg-secondary"
			>
				<Text class="flex-1 text-base text-foreground">{item.title}</Text>
				<Text class="text-sm text-muted-foreground">{when(item.changed)}</Text>
			</a>
		{/snippet}
	</List>
</View>
