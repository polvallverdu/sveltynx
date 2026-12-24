<script lang="ts">
	import { Button, Text, View } from '@sveltynx/kit/components';
	import Glass from '#lib/components/ui/Glass.svelte';

	const colors = ['#ef4444', '#f59e0b', '#22c55e', '#3b82f6', '#a855f7', '#ec4899'];
</script>

<View class="p-4">
	<View class="relative h-40 overflow-hidden rounded-xl">
		<View class="flex flex-row">
			{#each colors as color (color)}
				<View class="h-40 flex-1" style="background-color: {color}" />
			{/each}
		</View>
		<Glass class="absolute bottom-3 left-3 right-3 flex flex-row items-center justify-between rounded-2xl border border-border px-4 py-2">
			<Text class="text-base font-medium text-foreground">A floating bar</Text>
			<Button size="sm" variant="glass">Glass</Button>
		</Glass>
	</View>
</View>
