<script lang="ts">
	import { Select, View } from '@sveltynx/kit/components';

	const topics = [
		{ value: 'bug', label: 'A bug' },
		{ value: 'idea', label: 'An idea' },
		{ value: 'other', label: 'Something else' }
	] as const;

	let topic = $state<'bug' | 'idea' | 'other'>('idea');
</script>

<View class="flex flex-col gap-4 p-4">
	<Select name="topic" label="About" items={topics} bind:value={topic} />
	<Select label="Pick one" placeholder="Choose a topic" items={topics} />
</View>
