<!-- The distance of each of the last weeks. This one is yellow. -->
<script lang="ts">
	interface Props {
		weeks: readonly number[];
		class?: string;
	}
	let { weeks, class: className = '' }: Props = $props();

	const most = $derived(Math.max(...weeks, 1));
</script>

<view class="flex flex-row items-end gap-1.5 {className}" aria-hidden="true">
	{#each weeks as meters, week (week)}
		<view
			class="w-3 {week === weeks.length - 1 ? 'bg-primary' : 'bg-ridge'}"
			style="height: {Math.max(3, (meters / most) * 64)}px"
		></view>
	{/each}
</view>
