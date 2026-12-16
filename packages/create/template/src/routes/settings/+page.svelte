<script lang="ts">
	import { theme } from 'sveltynx/device';
	import Card from '#lib/components/ui/Card.svelte';
	import Header from '#lib/components/ui/Header.svelte';
	import Segments from '#lib/components/ui/Segments.svelte';

	const looks = [
		{ value: 'system', label: 'System' },
		{ value: 'light', label: 'Light' },
		{ value: 'dark', label: 'Dark' }
	] as const;
</script>

<view class="flex h-full flex-col">
	<Header title="Settings" />
	<scroll-view scroll-orientation="vertical" class="flex-1">
		<view class="p-4">
			<Card title="Appearance">
				<Segments
					class="mt-3"
					items={looks}
					value={theme.choice}
					onchange={(choice) => (theme.choice = choice)}
				/>
			</Card>
		</view>
	</scroll-view>
</view>
