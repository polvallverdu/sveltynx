<script lang="ts">
	import { Text, View } from '@sveltynx/kit/components';
	import Search from '#lib/components/ui/Search.svelte';

	let query = $state('Milk');
</script>

<View class="flex flex-col gap-3 p-4">
	<Search bind:value={query} placeholder="Find a note" />
	<Text class="text-muted-foreground">Looking for: {query}</Text>
</View>
