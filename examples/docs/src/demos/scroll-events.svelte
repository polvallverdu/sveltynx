<script lang="ts">
	import { ScrollView, Text, View } from '@sveltynx/kit/components';

	let top = $state(0);
</script>

<View class="flex h-full flex-col">
	<Text class="p-4 text-foreground">Scrolled {Math.round(top)}</Text>
	<ScrollView
		class="flex-1"
		onscroll={(event) => (top = event.detail.scrollTop)}
	>
		{#each Array.from({ length: 40 }, (_, index) => index) as index (index)}
			<Text class="px-4 py-3 text-foreground">Row {index + 1}</Text>
		{/each}
	</ScrollView>
</View>
