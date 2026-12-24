<!-- A long list whose rows each await a query, and the two redirects. They leave, so nothing checks itself. -->
<script lang="ts">
	import { Button, Header, List, Text, View } from '@sveltynx/kit/components';
	import { getAccount, getItems, getStock, leave } from '../shop.remote.ts';

	const items = Array.from({ length: 500 }, (_, id) => ({ id }));
</script>

<View class="flex h-full flex-col">
	<Header title="Stock" back="/remote" />
	<View class="flex flex-row gap-2 p-4">
		<Button variant="outline" ontap={() => void getAccount().refresh()}>My account</Button>
		<form {...leave}><Button type="submit" variant="outline">Leave</Button></form>
	</View>
	<!-- Without a connection it is what the server said last, and the rows have an error. -->
	<svelte:boundary>
		<Text class="px-4 text-muted-foreground">{(await getItems()).length} items in the shop</Text>
		{#snippet pending()}<Text class="px-4 text-muted-foreground">Asking</Text>{/snippet}
	</svelte:boundary>
	<List {items} class="flex-1" estimatedHeight={56}>
		{#snippet row(item)}
			<svelte:boundary>
				<Text class="px-4 py-4 text-foreground">Item {item.id}: {(await getStock(item.id)).stock} in stock</Text>
				{#snippet pending()}<Text class="px-4 py-4 text-muted-foreground">Item {item.id}</Text>{/snippet}
				{#snippet failed(error)}
					<Text class="px-4 py-4 text-destructive">Item {item.id}: {(error as App.Error).message}</Text>
				{/snippet}
			</svelte:boundary>
		{/snippet}
	</List>
</View>
