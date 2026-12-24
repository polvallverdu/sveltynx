<script lang="ts">
	import { Segments, Text, View } from '@sveltynx/kit/components';

	const looks = [
		{ value: 'system', label: 'System' },
		{ value: 'light', label: 'Light' },
		{ value: 'dark', label: 'Dark' }
	] as const;

	let look = $state<'system' | 'light' | 'dark'>('system');
</script>

<View class="flex flex-col gap-3 p-4">
	<Segments items={looks} bind:value={look} />
	<Text class="text-muted-foreground">Chosen: {look}</Text>
</View>
