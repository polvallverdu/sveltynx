<script lang="ts">
	import { Text, View } from '@sveltynx/kit/components';
	import { startViewTransition } from '@sveltynx/kit/transitions';

	let isLarge = $state(false);
</script>

<View class="h-72 p-4">
	<button
		class="flex gap-4 {isLarge ? 'flex-col' : 'flex-row items-center'}"
		ontap={() => startViewTransition(() => (isLarge = !isLarge))}
	>
		<View
			class="bg-primary {isLarge ? 'h-44 w-full rounded-3xl' : 'size-16 rounded-xl'}"
			style="view-transition-name: cover"
		/>
		<Text class="text-lg text-foreground" style="view-transition-name: title">Blue hour</Text>
	</button>
</View>
