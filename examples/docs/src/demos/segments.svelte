<script lang="ts">
	import Segments from '#lib/components/ui/Segments.svelte';

	const looks = [
		{ value: 'system', label: 'System' },
		{ value: 'light', label: 'Light' },
		{ value: 'dark', label: 'Dark' }
	] as const;

	let look = $state<'system' | 'light' | 'dark'>('system');
</script>

<view class="flex flex-col gap-3 p-4">
	<Segments items={looks} bind:value={look} />
	<text class="text-muted-foreground">Chosen: {look}</text>
</view>
