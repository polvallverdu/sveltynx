<script lang="ts">
	import { View } from '@sveltynx/kit/components';
	import RadioGroup from '#lib/components/ui/RadioGroup.svelte';

	const speeds = [
		{ value: 'slow', label: 'Slow' },
		{ value: 'normal', label: 'Normal' },
		{ value: 'fast', label: 'Fast' }
	] as const;

	let speed = $state<'slow' | 'normal' | 'fast'>('normal');
</script>

<View class="p-4">
	<RadioGroup label="Speed" name="speed" items={speeds} bind:value={speed} />
</View>
