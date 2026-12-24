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

<View class="screen">
	<Header title="Settings" />
	<ScrollView class="fill">
		<View class="content">
			<Card title="Appearance">
				<Segments
					items={looks}
					value={theme.choice}
					onchange={(choice) => (theme.choice = choice)}
				/>
			</Card>
		</View>
	</ScrollView>
</View>
