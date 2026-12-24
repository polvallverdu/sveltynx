<script lang="ts">
	import { theme } from 'sveltynx/device';
	import { Segments, Text, View } from '@sveltynx/kit/components';

	const looks = [
		{ value: 'system', label: 'System' },
		{ value: 'light', label: 'Light' },
		{ value: 'dark', label: 'Dark' }
	] as const;
</script>

<View class="flex flex-col gap-3 p-4">
	<Text class="text-foreground">Now: {theme.current}</Text>
	<Segments items={looks} value={theme.choice} onchange={(choice) => (theme.choice = choice)} />
</View>
