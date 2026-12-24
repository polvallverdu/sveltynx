<script lang="ts">
	import { theme } from 'sveltynx/device';
	import Card from '#lib/components/ui/Card.svelte';
	import { Header, ScrollView, Segments, View } from '@sveltynx/kit/components';

	const looks = [
		{ value: 'system', label: 'System' },
		{ value: 'light', label: 'Light' },
		{ value: 'dark', label: 'Dark' }
	] as const;
</script>

<View class="flex h-full flex-col">
	<Header title="Settings" />
	<ScrollView class="flex-1">
		<View class="p-4">
			<Card title="Appearance">
				<Segments
					class="mt-3"
					items={looks}
					value={theme.choice}
					onchange={(choice) => (theme.choice = choice)}
				/>
			</Card>
		</View>
	</ScrollView>
</View>
