<script lang="ts">
	import { Text } from '@sveltynx/kit/components';
	import { answer } from '#lib/async.ts';

	let { word }: { word: string } = $props();
	// svelte-ignore state_referenced_locally
	const first = await answer(word);
	const second = $derived(await answer(`${word}!`));
</script>

<Text class="text-foreground">{first} {second}</Text>
