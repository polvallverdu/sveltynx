<script lang="ts">
	import Search from '#lib/components/ui/Search.svelte';

	let query = $state('Milk');
</script>

<view class="flex flex-col gap-3 p-4">
	<Search bind:value={query} placeholder="Find a note" />
	<text class="text-muted-foreground">Looking for: {query}</text>
</view>
