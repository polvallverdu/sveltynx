<script lang="ts">
	import { Text } from '@sveltynx/kit/components';
	import { getStock } from './shop.remote.ts';

	let { ids, onstock }: { ids: number[]; onstock: (text: string) => void } = $props();

	const queries = $derived(ids.map((id) => getStock(id)));
	const text = $derived(
		queries.flatMap(({ current }) => (current ? [`${current.stock}/${current.together}`] : [])).join(' ')
	);
	$effect(() => onstock(text));
</script>

<Text class="text-foreground">In stock: {text}</Text>
