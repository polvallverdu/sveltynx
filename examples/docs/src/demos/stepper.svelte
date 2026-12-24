<script lang="ts">
	import { View } from '@sveltynx/kit/components';
	import Stepper from '#lib/components/ui/Stepper.svelte';

	let quantity = $state(2);
	let rating = $state(3.5);
</script>

<View class="flex flex-col gap-4 p-4">
	<Stepper label="Quantity" name="quantity" min={0} max={10} bind:value={quantity} />
	<Stepper label="Rating" min={0} max={5} step={0.5} bind:value={rating} />
</View>
