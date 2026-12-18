<script lang="ts">
	import Button from '#lib/components/ui/Button.svelte';
	import Glass from '#lib/components/ui/Glass.svelte';

	const colors = ['#ef4444', '#f59e0b', '#22c55e', '#3b82f6', '#a855f7', '#ec4899'];
</script>

<view class="p-4">
	<view class="relative h-40 overflow-hidden rounded-xl">
		<view class="flex flex-row">
			{#each colors as color (color)}
				<view class="h-40 flex-1" style="background-color: {color}"></view>
			{/each}
		</view>
		<Glass class="absolute bottom-3 left-3 right-3 flex flex-row items-center justify-between rounded-2xl border border-border px-4 py-2">
			<text class="text-base font-medium text-foreground">A floating bar</text>
			<Button size="sm" variant="glass">Glass</Button>
		</Glass>
	</view>
</view>
