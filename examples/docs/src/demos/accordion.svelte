<script lang="ts">
	import { Text, View } from '@sveltynx/kit/components';
	import Accordion from '#lib/components/ui/Accordion.svelte';

	const questions = [
		{ value: 'cost', title: 'What does it cost?', answer: 'Nothing. It is a file in your app.' },
		{ value: 'phone', title: 'Does it run on a phone?', answer: 'Yes, and on the website.' },
		{ value: 'change', title: 'Can I change it?', answer: 'Yes. It is yours.' }
	];

	let open = $state(['cost']);
</script>

<View class="p-4">
	<Accordion items={questions} bind:value={open}>
		{#snippet content(item)}
			<Text class="text-base text-muted-foreground">{item.answer}</Text>
		{/snippet}
	</Accordion>
</View>
