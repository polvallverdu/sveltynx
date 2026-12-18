<script lang="ts">
	import { theme } from 'sveltynx/device';
	import Segments from '#lib/components/ui/Segments.svelte';

	const looks = [
		{ value: 'system', label: 'System' },
		{ value: 'light', label: 'Light' },
		{ value: 'dark', label: 'Dark' }
	] as const;
</script>

<view class="flex flex-col gap-3 p-4">
	<text class="text-foreground">Now: {theme.current}</text>
	<Segments items={looks} value={theme.choice} onchange={(choice) => (theme.choice = choice)} />
</view>
