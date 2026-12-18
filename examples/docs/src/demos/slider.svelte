<script lang="ts">
	import { Slider } from '@sveltynx/kit/components';

	let volume = $state(30);
	let degrees = $state(19.5);
</script>

<view class="flex flex-col gap-2 p-4">
	<text class="text-base text-foreground">Volume {volume}</text>
	<Slider bind:value={volume} aria-label="Volume" />
	<text class="text-base text-foreground">{degrees} degrees</text>
	<Slider
		bind:value={degrees}
		min={15}
		max={25}
		step={0.5}
		aria-label="Heating"
		aria-valuetext="{degrees} degrees"
		style="--slider-color: #2563eb"
	/>
</view>
