<script lang="ts">
	import { ScrollView, Text, View } from '@sveltynx/kit/components';
</script>

<View class="relative h-full">
	<View class="clock absolute left-0 right-0 top-0 z-10 bg-background" />
	<a href="/" class="back absolute left-4 z-10 rounded-full border border-border bg-background px-4 py-2">
		<Text class="text-foreground">Back</Text>
	</a>
	<ScrollView class="h-full">
		<!-- A photo or a map goes here. -->
		<View class="h-64 bg-primary" />
		{#each Array.from({ length: 20 }, (_, index) => index) as index (index)}
			<Text class="px-4 py-3 text-foreground">Row {index + 1}</Text>
		{/each}
	</ScrollView>
</View>

<style>
	.clock {
		height: var(--safe-top);
	}
	.back {
		top: calc(var(--safe-top) + 12px);
	}
</style>
