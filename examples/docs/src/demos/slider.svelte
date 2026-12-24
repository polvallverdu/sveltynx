<script lang="ts">
	import { Slider, Text, View } from '@sveltynx/kit/components';

	let volume = $state(30);
	let degrees = $state(19.5);
</script>

<View class="flex flex-col gap-2 p-4">
	<Text class="text-base text-foreground">Volume {volume}</Text>
	<Slider bind:value={volume} aria-label="Volume" />
	<Text class="text-base text-foreground">{degrees} degrees</Text>
	<Slider
		bind:value={degrees}
		min={15}
		max={25}
		step={0.5}
		aria-label="Heating"
		aria-valuetext="{degrees} degrees"
		style="--slider-color: #2563eb"
	/>
</View>
