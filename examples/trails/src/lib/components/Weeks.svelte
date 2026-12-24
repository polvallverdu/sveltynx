<!-- The distance of each of the last weeks. This one is yellow. -->
<script lang="ts">
	import { Text, View } from '@sveltynx/kit/components';

	interface Props {
		weeks: readonly number[];
		class?: string;
	}
	let { weeks, class: className = '' }: Props = $props();

	const most = $derived(Math.max(...weeks, 1));
</script>

<View class="flex flex-col items-end justify-between {className}" aria-hidden="true">
	<Text class="text-right text-base text-muted-foreground">Last {weeks.length} weeks</Text>
	<View class="flex flex-row items-end gap-1.5">
		{#each weeks as meters, week (week)}
			<View
				class="w-3 {week === weeks.length - 1 ? 'bg-primary' : 'bg-ridge'}"
				style="height: {Math.max(3, (meters / most) * 56)}px"
			/>
		{/each}
	</View>
</View>
